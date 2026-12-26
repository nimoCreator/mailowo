package pl.nimo.mailowo

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLDecoder
import java.time.OffsetDateTime

/** Reguły bez zależności od Androida, sprawdzane testami jednostkowymi. */

data class Feed(val count: Int?, val mails: List<Mail>)

sealed interface CheckResult {
    data class Ok(val unread: Int, val mails: List<Mail> = emptyList()) : CheckResult
    data object SignedOut : CheckResult
    /** Brak sieci, zmieniona strona itp. Ostatni znany stan zostaje. */
    data class Failed(val reason: String) : CheckResult
}

private fun decodeXml(s: String): String = s
    .replace(Regex("<!\\[CDATA\\[([\\s\\S]*?)]]>")) { it.groupValues[1] }
    .replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'")
    .replace(Regex("&#(\\d{1,7});")) { m ->
        m.groupValues[1].toInt().takeIf(Character::isValidCodePoint)?.let { String(Character.toChars(it)) } ?: ""
    }
    .replace("&amp;", "&").trim()

private fun inner(xml: String, tag: String): String =
    xml.substringAfter("<$tag>", "").substringBefore("</$tag>", "")

/** Kanał Atom Gmaila. count == null znaczy, że to nie jest kanał (np. strona logowania). */
fun parseGmailFeed(xml: String): Feed {
    val entries = Regex("<entry>([\\s\\S]*?)</entry>").findAll(xml).map { m ->
        val body = m.groupValues[1]
        val author = inner(body, "author")
        Mail(
            author = decodeXml(inner(author, "name")).ifEmpty { decodeXml(inner(author, "email")) },
            title = decodeXml(inner(body, "title")),
            summary = decodeXml(inner(body, "summary")),
            issued = runCatching { OffsetDateTime.parse(decodeXml(inner(body, "issued"))).toInstant().toEpochMilli() }.getOrDefault(0),
        )
    }.toList()
    return Feed(inner(xml, "fullcount").trim().toIntOrNull(), entries)
}

fun gmailFeedUrl(accountUrl: String): String =
    (Regex("^https://mail\\.google\\.com/mail/u/\\d+/").find(accountUrl)?.value ?: Provider.GMAIL.url) + "feed/atom"

/** Co pokazać w powiadomieniu. added == 0 znaczy: nic nowego. */
data class NewMail(val added: Int, val mails: List<Mail>)

/**
 * Łączy wynik sprawdzenia z poprzednim stanem. Pierwsze udane sprawdzenie tylko zapamiętuje stan,
 * żeby po dodaniu konta nie zasypać powiadomieniami o starej poczcie.
 */
fun applyCheck(prev: Inbox, result: CheckResult, now: Long): Pair<Inbox, NewMail> {
    val none = NewMail(0, emptyList())
    return when (result) {
        is CheckResult.Failed -> prev to none
        CheckResult.SignedOut -> prev.copy(signedOut = true, unread = null, mails = emptyList(), checkedAt = now) to none
        is CheckResult.Ok -> {
            val newest = maxOf(prev.newestIssued, result.mails.maxOfOrNull { it.issued } ?: 0)
            val next = Inbox(result.unread, result.mails, false, now, newest)
            val firstTime = prev.checkedAt == 0L || prev.signedOut || prev.unread == null
            val fresh = when {
                firstTime -> none
                result.mails.isNotEmpty() -> result.mails.filter { it.issued > prev.newestIssued }.let { NewMail(it.size, it) }
                else -> NewMail((result.unread - prev.unread!!).coerceAtLeast(0), emptyList())
            }
            next to fresh
        }
    }
}

/** Dane z synchronizacji: lista kont z komputera i wspólne ustawienia. */
data class SyncPayload(val accounts: List<Account>, val theme: String?, val language: String?)

const val SYNC_FILE = "mailowo-settings.json"

fun parseSyncPayload(content: String): SyncPayload? {
    val o = runCatching { JSONObject(content) }.getOrNull() ?: return null
    if (o.optString("app") != "mailowo") return null
    val accounts = o.optJSONArray("accounts") ?: return null
    val settings = o.optJSONObject("settings")
    return SyncPayload(
        Account.listFromJson(accounts),
        settings?.optString("theme")?.takeIf { it in listOf("dark", "light", "system") },
        settings?.optString("language")?.takeIf { it in listOf("pl", "en") },
    )
}

/** Konta z komputera wyznaczają listę i kolejność, konta dodane na telefonie zostają na końcu. */
fun mergeAccounts(local: List<Account>, remote: List<Account>): List<Account> {
    val byId = local.associateBy { it.id }
    val fromRemote = remote.map { it.copy(synced = true, desktopSite = byId[it.id]?.desktopSite ?: false) }
    val ids = fromRemote.map { it.id }.toSet()
    return fromRemote + local.filter { !it.synced && it.id !in ids }
}

/** Link z wiadomości: adres do otwarcia w przeglądarce albo null, jeśli ma zostać w aplikacji. */
fun externalTarget(url: String, account: Account): String? {
    val host = hostOf(url) ?: return null
    if (hostMatches(host, listOf("google.com")) && URI(url).path == "/url") {
        val target = URI(url).rawQuery.orEmpty().split('&')
            .firstOrNull { it.startsWith("q=") || it.startsWith("url=") }?.substringAfter('=')
            ?.let { URLDecoder.decode(it, "UTF-8") }
        if (target != null && hostOf(target) != null) return externalTarget(target, account)
    }
    if (hostMatches(host, listOf("safelinks.protection.outlook.com"))) return url
    if (hostMatches(host, account.provider.inAppHosts) || host == hostOf(account.url)) return null
    return url
}

/** Przeglądarka systemowa bez znacznika WebView, tak jak wersja na Windows usuwa znacznik Electrona. */
fun browserUserAgent(webViewUa: String, desktop: Boolean): String {
    val chrome = Regex("Chrome/(\\d+)").find(webViewUa)?.groupValues?.get(1) ?: "140"
    if (desktop) {
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome.0.0.0 Safari/537.36"
    }
    return webViewUa.replace("; wv)", ")").replace(Regex("\\s?Version/[\\d.]+"), "")
}

/** Nowsze wydanie aplikacji na telefon. */
data class Update(val version: String, val url: String, val size: Long, val sha256: String?, val notes: String)

const val RELEASE_TAG = "android-v"

fun isNewer(candidate: String, current: String): Boolean {
    fun parts(v: String) = v.split('.').map { it.toIntOrNull() ?: 0 }
    val a = parts(candidate)
    val b = parts(current)
    for (i in 0 until maxOf(a.size, b.size)) {
        val d = a.getOrElse(i) { 0 }.compareTo(b.getOrElse(i) { 0 })
        if (d != 0) return d > 0
    }
    return false
}

/** Wydania na Windows i na telefon są w jednym repozytorium; telefon patrzy tylko na tagi android-vX.Y.Z. */
fun findUpdate(releases: JSONArray, current: String): Update? {
    var best: Update? = null
    for (i in 0 until releases.length()) {
        val r = releases.getJSONObject(i)
        val tag = r.optString("tag_name")
        if (r.optBoolean("draft") || !Regex("$RELEASE_TAG\\d+\\.\\d+\\.\\d+").matches(tag)) continue
        val version = tag.removePrefix(RELEASE_TAG)
        if (!isNewer(version, best?.version ?: current)) continue
        val assets = r.optJSONArray("assets") ?: continue
        val apk = (0 until assets.length()).map(assets::getJSONObject).firstOrNull { it.optString("name").endsWith(".apk") } ?: continue
        val url = apk.optString("browser_download_url")
        if (!url.startsWith("https://github.com/")) continue
        val digest = apk.optString("digest").takeIf { it.startsWith("sha256:") }?.removePrefix("sha256:")
        best = Update(version, url, apk.optLong("size"), digest, r.optString("body").trim())
    }
    return best
}
