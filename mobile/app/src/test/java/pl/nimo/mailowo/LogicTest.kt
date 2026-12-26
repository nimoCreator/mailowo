package pl.nimo.mailowo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LogicTest {
    private fun entry(title: String, issued: String) =
        "<entry><title>$title</title><summary>x</summary><issued>$issued</issued><author><name>Jan &amp; Ola</name><email>j@example.com</email></author></entry>"

    private val feed = "<?xml version=\"1.0\"?><feed><title>Gmail</title><fullcount>2</fullcount>" +
        entry("Faktura &#39;12&#39;", "2026-12-20T10:00:00Z") + entry("", "2026-12-19T10:00:00Z") + "</feed>"

    private fun mail(issued: Long) = Mail("a", "t", "", issued)
    private val gmail = Account("g", Provider.GMAIL, "Praca", Provider.GMAIL.url, "#ea4335")

    @Test fun readsGmailFeed() {
        val f = parseGmailFeed(feed)
        assertEquals(2, f.count)
        assertEquals("Jan & Ola", f.mails[0].author)
        assertEquals("Faktura '12'", f.mails[0].title)
        assertEquals("", f.mails[1].title)
        assertEquals(86_400_000L, f.mails[0].issued - f.mails[1].issued)
    }

    @Test fun loginPageIsNotAFeed() = assertNull(parseGmailFeed("<html><title>Sign in</title></html>").count)

    @Test fun feedUrlKeepsAccountIndex() {
        assertEquals("https://mail.google.com/mail/u/2/feed/atom", gmailFeedUrl("https://mail.google.com/mail/u/2/#inbox"))
        assertEquals("https://mail.google.com/mail/u/0/feed/atom", gmailFeedUrl("https://mail.google.com/"))
    }

    @Test fun firstCheckIsSilentAndNextReportsOnlyNewMail() {
        val (first, none) = applyCheck(Inbox(), CheckResult.Ok(2, listOf(mail(20), mail(10))), 1)
        assertEquals(0, none.added)
        // Przeczytanie jednej wiadomości odsłania starszą: to nie jest nowa poczta.
        val (second, older) = applyCheck(first, CheckResult.Ok(2, listOf(mail(10), mail(5))), 2)
        assertEquals(0, older.added)
        val (_, fresh) = applyCheck(second, CheckResult.Ok(3, listOf(mail(30), mail(10), mail(5))), 3)
        assertEquals(listOf(mail(30)), fresh.mails)
    }

    @Test fun newMailAfterEmptyInboxIsReported() {
        val (empty, _) = applyCheck(Inbox(), CheckResult.Ok(0), 1)
        assertEquals(1, applyCheck(empty, CheckResult.Ok(1, listOf(mail(30))), 2).second.added)
    }

    @Test fun pagesWithoutDetailsReportTheIncrease() {
        val (a, _) = applyCheck(Inbox(), CheckResult.Ok(1), 1)
        val (b, more) = applyCheck(a, CheckResult.Ok(4), 2)
        assertEquals(3, more.added)
        assertEquals(0, applyCheck(b, CheckResult.Ok(2), 3).second.added)
    }

    @Test fun failureKeepsLastStateAndSignInIsSilent() {
        val (a, _) = applyCheck(Inbox(), CheckResult.Ok(4), 1)
        assertEquals(a, applyCheck(a, CheckResult.Failed("offline"), 2).first)
        val (out, _) = applyCheck(a, CheckResult.SignedOut, 3)
        assertNull(out.unread)
        assertEquals(0, applyCheck(out, CheckResult.Ok(9), 4).second.added)
    }

    @Test fun readsDesktopSyncFile() {
        val p = parseSyncPayload(
            """{"app":"mailowo","version":1,"updatedAt":1,"device":"PC","settings":{"theme":"light","language":"en","sleepAfterMin":10},
            "accounts":[{"id":"1","provider":"gmail","name":"A","url":"https://mail.google.com/mail/u/0/","color":"#ea4335","icon":null,"avatar":null,"notify":true},
            {"id":"2","provider":"nowy","name":"B","url":"https://poczta.example.com/","color":"zły","icon":"data:image/png;base64,AA==","notify":false},
            {"id":"3","provider":"custom","name":"C","url":"javascript:alert(1)","color":"#000000"}]}""",
        )!!
        assertEquals(listOf("1", "2"), p.accounts.map { it.id })
        assertEquals(Provider.CUSTOM, p.accounts[1].provider)
        assertEquals("#7c5cff", p.accounts[1].color)
        assertNull(p.accounts[0].icon)
        assertEquals("light", p.theme)
        assertNull(parseSyncPayload("{}"))
        assertNull(parseSyncPayload("nie json"))
    }

    @Test fun mergeKeepsLocalAccountsAndDropsRemovedSyncedOnes() {
        val local = listOf(gmail.copy(id = "old", synced = true), gmail.copy(id = "b", synced = true, desktopSite = true), gmail.copy(id = "mine"))
        val merged = mergeAccounts(local, listOf(gmail.copy(id = "a"), gmail.copy(id = "b")))
        assertEquals(listOf("a", "b", "mine"), merged.map { it.id })
        assertEquals(true, merged[1].desktopSite)
    }

    @Test fun accountsSurviveSaving() {
        val a = gmail.copy(icon = "data:image/png;base64,AA==", notify = false, synced = true, desktopSite = true)
        assertEquals(a, Account.fromJson(a.toJson()))
        val inbox = Inbox(2, listOf(mail(3)), false, 5, 3)
        assertEquals(inbox, Inbox.fromJson(inbox.toJson()))
        assertEquals(Inbox(), Inbox.fromJson(Inbox().toJson()))
    }

    @Test fun mailLinksGoToTheBrowser() {
        assertEquals("https://example.com/a?b=1", externalTarget("https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1&sa=D", gmail))
        assertEquals("https://example.com/", externalTarget("https://example.com/", gmail))
        assertNull(externalTarget("https://accounts.google.com/x", gmail))
        assertEquals("https://notgoogle.com/", externalTarget("https://notgoogle.com/", gmail))
        val safe = "https://eur01.safelinks.protection.outlook.com/?url=x"
        assertEquals(safe, externalTarget(safe, gmail.copy(provider = Provider.OUTLOOK_WORK)))
    }

    @Test fun userAgentHasNoWebViewMarker() {
        val ua = "Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/X; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.7499.1 Mobile Safari/537.36"
        assertEquals("Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.7499.1 Mobile Safari/537.36", browserUserAgent(ua, false))
        assertEquals(true, "Windows" in browserUserAgent(ua, true) && "Chrome/143." in browserUserAgent(ua, true))
    }

    @Test fun findsNewestPhoneRelease() {
        fun release(tag: String, extra: String = "") = """{"tag_name":"$tag","body":"- Nowe","assets":[{"name":"opis.txt"},
            {"name":"Mailowo.apk","size":5,"digest":"sha256:ab","browser_download_url":"https://github.com/x/$tag.apk"}]$extra}"""
        val all = org.json.JSONArray(listOf(release("v0.9.0"), release("android-v0.9.0"), release("android-v0.10.0"),
            release("android-v2.0.0", ",\"draft\":true"), release("android-v0.2.0")).joinToString(",", "[", "]"))
        assertEquals(Update("0.10.0", "https://github.com/x/android-v0.10.0.apk", 5, "ab", "- Nowe"), findUpdate(all, "0.2.0"))
        assertNull(findUpdate(all, "0.10.0"))
        assertNull(findUpdate(org.json.JSONArray("[]"), "0.1.0"))
    }

    @Test fun initials() {
        assertEquals("JK", gmail.copy(name = "jan kowalski").initials)
        assertEquals("PR", gmail.initials)
    }
}
