package pl.nimo.mailowo

import android.util.Log
import android.view.View
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine

/**
 * Sprawdza nową pocztę. Gmail przez kanał Atom zalogowanej sesji, więc wynik nie zależy od otwartego
 * folderu. Pozostałe skrzynki przez stronę wczytaną w niewidocznym widoku.
 */
class Checker(private val app: App) {
    /** Skrzynka widoczna teraz na ekranie: o niej nie trzeba powiadamiać. */
    var visibleId: String? = null

    /** Rośnie, gdy system zabił stronę i widok trzeba utworzyć od nowa. */
    val lostViews = MutableStateFlow(0)

    private val mutex = Mutex()
    private val pending = HashMap<String, Job>()

    fun viewLost(@Suppress("UNUSED_PARAMETER") id: String) {
        lostViews.value++
    }

    /** Sprawdza wszystkie skrzynki. Równoległe wywołania czekają na swoją kolej. */
    suspend fun checkAll() = mutex.withLock {
        if (!app.web.supported) return@withLock
        app.store.update { it.copy(checking = true) }
        try {
            val (gmail, pages) = app.store.state.value.accounts.partition { it.provider == Provider.GMAIL }
            coroutineScope {
                val feeds = gmail.map { async { apply(it, gmail(it)) } }
                // Strony po kolei, bo każda zajmuje dużo pamięci.
                val rest = async { pages.forEach { apply(it, page(it)) } }
                feeds.awaitAll()
                rest.await()
            }
        } finally {
            app.store.update { it.copy(checking = false) }
        }
    }

    /** Po wejściu na stronę Gmaila, np. tuż po zalogowaniu lub przeczytaniu wiadomości. */
    fun checkSoon(id: String) {
        pending[id]?.cancel()
        pending[id] = app.scope.launch {
            delay(1_500)
            val account = app.store.state.value.accounts.firstOrNull { it.id == id } ?: return@launch
            apply(account, gmail(account))
        }
    }

    /** Odświeża licznik otwartej skrzynki. */
    suspend fun checkVisible(account: Account) {
        if (account.provider == Provider.GMAIL) return apply(account, gmail(account))
        val view = app.web.peekLive(account.id) ?: return
        read(view, account)?.let { apply(account, it) }
    }

    private fun apply(account: Account, result: CheckResult) {
        if (result is CheckResult.Failed) Log.w(TAG, "check failed (${account.provider.id}): ${result.reason}")
        var fresh = NewMail(0, emptyList())
        app.store.update { s ->
            if (s.accounts.none { it.id == account.id }) return@update s
            val (inbox, new) = applyCheck(s.inbox(account.id), result, System.currentTimeMillis())
            fresh = new
            s.copy(inboxes = s.inboxes + (account.id to inbox))
        }
        val s = app.store.state.value
        val current = s.accounts.firstOrNull { it.id == account.id } ?: return
        if (s.inbox(account.id).unread == 0) Notifier.cancel(app, current)
        if (fresh.added > 0 && s.settings.notifications && current.notify && visibleId != current.id) {
            Notifier.newMail(app, current, fresh, s)
        }
    }

    private suspend fun gmail(account: Account): CheckResult {
        val cookies = app.web.cookies(account)
        val ua = browserUserAgent(WebSettings.getDefaultUserAgent(app), false)
        return withContext(Dispatchers.IO) {
            try {
                fetchFeed(gmailFeedUrl(account.url), ua, cookies)
            } catch (e: Exception) {
                CheckResult.Failed(e.toString())
            }
        }
    }

    private fun fetchFeed(start: String, ua: String, cookies: android.webkit.CookieManager): CheckResult {
        var url = start
        repeat(6) {
            val cookie = cookies.getCookie(url) ?: return CheckResult.SignedOut
            val c = URL(url).openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false // Ciasteczka trzeba dobrać osobno dla każdego adresu.
                c.useCaches = false
                c.connectTimeout = 15_000
                c.readTimeout = 20_000
                c.setRequestProperty("User-Agent", ua)
                c.setRequestProperty("Cookie", cookie)
                val code = c.responseCode
                c.headerFields.filterKeys { it.equals("set-cookie", true) }.values.flatten().forEach { cookies.setCookie(url, it) }
                if (code == 401 || code == 403) return CheckResult.SignedOut
                if (code in 300..399) {
                    val next = URL(URL(url), c.getHeaderField("Location") ?: return CheckResult.Failed("redirect")).toString()
                    val host = hostOf(next)
                    if (!next.startsWith("https://") || host == null || !hostMatches(host, listOf("google.com"))) return CheckResult.Failed("redirect")
                    url = next
                    return@repeat
                }
                if (code != 200) return CheckResult.Failed("HTTP $code")
                val feed = parseGmailFeed(c.inputStream.bufferedReader().readText())
                return feed.count?.let { CheckResult.Ok(it, feed.mails) } ?: CheckResult.SignedOut
            } finally {
                c.disconnect()
            }
        }
        return CheckResult.Failed("too many redirects")
    }

    /** Wczytuje stronę w niewidocznym widoku i czeka, aż licznik się ustali. */
    private suspend fun page(account: Account): CheckResult = withContext(Dispatchers.Main) {
        // Lista folderów Outlooka (z licznikiem Odebranych) jest widoczna tylko w szerokiej wersji strony.
        val desktop = account.provider.isOutlook || account.desktopSite
        val view = app.web.create(account, desktop)
        try {
            view.webViewClient = object : WebViewClient() {
                override fun onRenderProcessGone(v: WebView, detail: android.webkit.RenderProcessGoneDetail) = true
            }
            val density = app.resources.displayMetrics.density
            val w = ((if (desktop) 1280 else 412) * density).toInt()
            val h = (900 * density).toInt()
            view.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
            view.layout(0, 0, w, h)
            view.loadUrl(account.url)

            var last: CheckResult? = null
            var same = 0
            repeat(PAGE_TIMEOUT_S) {
                delay(1_000)
                val now = read(view, account)
                same = if (now != null && now == last) same + 1 else 0
                last = now
                if (same >= STABLE_READS) return@withContext now!!
            }
            last ?: CheckResult.Failed("page timeout")
        } finally {
            view.destroy()
        }
    }

    private suspend fun read(view: WebView, account: Account): CheckResult? = suspendCoroutine { c ->
        view.evaluateJavascript(unreadScript(account.provider)) { c.resume(parseScriptResult(it)) }
    }

    private companion object {
        const val TAG = "Mailowo"
        const val PAGE_TIMEOUT_S = 40
        const val STABLE_READS = 4
    }
}
