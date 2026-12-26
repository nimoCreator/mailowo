package pl.nimo.mailowo

import android.os.ParcelFileDescriptor
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class AppTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val app get() = instrumentation.targetContext.applicationContext as App

    private val gmail = Account("t1", Provider.GMAIL, "Prywatny", Provider.GMAIL.url, "#ea4335")
    private val second = Account("t2", Provider.GMAIL, "Firma", Provider.GMAIL.url, "#188038")
    private val outlook = Account("t3", Provider.OUTLOOK_WORK, "Uczelnia", Provider.OUTLOOK_WORK.url, "#0f6cbd")
    private val web = Account("t4", Provider.CUSTOM, "Moja domena", "https://poczta.example.com/", "#7c5cff")

    private fun <T> onMain(block: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return result!!.getOrThrow()
    }

    private fun shell(command: String) = instrumentation.uiAutomation.executeShellCommand(command).let {
        ParcelFileDescriptor.AutoCloseInputStream(it).use { s -> s.readBytes().decodeToString() }
    }

    private fun shot(name: String) {
        Thread.sleep(1_500)
        shell("screencap -p /data/local/tmp/$name.png")
    }

    @Before fun start() {
        shell("pm grant pl.nimo.mailowo android.permission.POST_NOTIFICATIONS")
        app.store.update { State() }
    }

    @After fun clean() {
        app.store.update { State() }
    }

    private fun evaluate(account: Account, html: String, host: String): String {
        val result = CompletableFuture<String>()
        lateinit var view: WebView
        onMain {
            view = app.web.create(account, false)
            view.webViewClient = object : android.webkit.WebViewClient() {
                override fun onPageFinished(v: WebView, url: String) {
                    v.evaluateJavascript(unreadScript(account.provider)) { result.complete(it) }
                }
            }
            view.loadDataWithBaseURL("https://$host/", html, "text/html", "utf-8", null)
        }
        return result.get(20, TimeUnit.SECONDS).also { onMain { view.destroy() } }
    }

    @Test fun profilesKeepSignInsApart() {
        assertTrue("WebView bez profili", onMain { app.web.supported })
        val done = CompletableFuture<Boolean>()
        onMain { app.web.cookies(gmail).setCookie("https://mail.google.com/", "SID=one") { done.complete(it) } }
        assertTrue(done.get(10, TimeUnit.SECONDS))
        assertEquals("SID=one", onMain { app.web.cookies(gmail).getCookie("https://mail.google.com/") })
        assertEquals(null, onMain { app.web.cookies(second).getCookie("https://mail.google.com/") })
        onMain { app.web.cookies(gmail).removeAllCookies(null) }
    }

    @Test fun readsCountersFromPages() {
        assertEquals("7", evaluate(web, "<title>Odebrane (7) - Poczta</title><p>x</p>", "poczta.example.com"))
        assertEquals("0", evaluate(web, "<title>Odebrane - Poczta</title><p>x</p>", "poczta.example.com"))
        assertEquals("\"login\"", evaluate(web, "<title>Poczta</title><input type=password>", "poczta.example.com"))
        val tree = { label: String -> "<title>Mail</title><div role=treeitem aria-label=\"Archiwum 9 nieprzeczytane\">a</div><div role=treeitem aria-label=\"$label\">x</div>" }
        assertEquals("12", evaluate(outlook, tree("Skrzynka odbiorcza 12 nieprzeczytane"), "outlook.office.com"))
        assertEquals("1234", evaluate(outlook, tree("Inbox, 1,234 unread"), "outlook.office.com"))
        assertEquals("0", evaluate(outlook, tree("Inbox"), "outlook.office.com"))
        assertEquals("null", evaluate(outlook, "<title>Mail</title>", "outlook.office.com"))
    }

    @Test fun tokenIsStoredEncrypted() {
        app.store.token = "ghp_secret"
        assertEquals("ghp_secret", app.store.token)
        val saved = app.getSharedPreferences("mailowo", 0).getString("token", "")!!
        assertTrue("ghp_secret" !in saved)
        app.store.token = null
        assertEquals(null, app.store.token)
    }

    @Test fun checkWithoutSignInAsksToSignIn() {
        app.store.update { it.copy(accounts = listOf(gmail)) }
        onMain { app.web.cookies(gmail).removeAllCookies(null) }
        runBlocking { withTimeout(60_000) { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) { app.checker.checkAll() } } }
        assertTrue(app.store.state.value.inbox("t1").signedOut)
        assertEquals(false, app.store.state.value.checking)
    }

    /** Uruchamiany osobno przez emulator-test.sh: udana aktualizacja zamyka aplikację razem z testem. */
    @Test fun selfUpdate() {
        val path = InstrumentationRegistry.getArguments().getString("updateApk")
        org.junit.Assume.assumeTrue(path != null)
        ActivityScenario.launch(MainActivity::class.java)
        app.updater.installFile(java.io.File(path!!))
        Thread.sleep(30_000)
    }

    @Test fun screens() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            shot("1-start")
            val now = System.currentTimeMillis()
            val mails = listOf(Mail("Anna Nowak", "Faktura za grudzień", "W załączniku przesyłam fakturę.", now), Mail("Sklep", "Paczka jest w drodze", "", now - 1000))
            app.store.update {
                it.copy(
                    accounts = listOf(gmail, second, outlook, web),
                    inboxes = mapOf(
                        "t1" to Inbox(2, mails, false, now, now), "t2" to Inbox(0, emptyList(), false, now, now),
                        "t3" to Inbox(5, emptyList(), false, now), "t4" to Inbox(signedOut = true, checkedAt = now),
                    ),
                )
            }
            shot("2-przeglad")
            onMain { Notifier.newMail(app, gmail, NewMail(2, mails), app.store.state.value) }
            onMain { Notifier.newMail(app, second, NewMail(1, mails.take(1)), app.store.state.value) }
            assertTrue(shell("dumpsys notification --noredact").contains("Anna Nowak"))
            shell("cmd statusbar expand-notifications")
            shot("3-powiadomienia")
            shell("cmd statusbar collapse")
            scenario.onActivity { it.go(Screen.Settings) }
            shot("4-ustawienia")
            scenario.onActivity { it.go(Screen.Edit(null)) }
            shot("5-dodaj")
            app.store.update { it.copy(settings = it.settings.copy(theme = "light", language = "en")) }
            scenario.onActivity { it.go(Screen.Home) }
            shot("6-jasny")
            for ((name, account) in listOf("7-gmail" to gmail, "8-outlook" to outlook)) {
                scenario.onActivity { it.go(Screen.Mailbox(account.id)) }
                Thread.sleep(15_000)
                shot(name)
            }
        }
    }
}
