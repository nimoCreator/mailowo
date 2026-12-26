package pl.nimo.mailowo

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.os.Message
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.net.toUri
import androidx.webkit.ProfileStore
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Strony poczty. Każde konto ma własny profil WebView (osobne ciasteczka i dane), dzięki czemu
 * można być zalogowanym na wiele kont Gmail naraz. Wszystkie metody tylko z głównego wątku.
 */
class WebViews(private val app: App) {
    val supported: Boolean by lazy {
        WebView.getCurrentWebViewPackage() != null && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
    }

    /** Widoki na ekranie potrzebują aktywności, bo pokazują własne okna (np. listy wyboru na stronach). */
    var activity: Activity? = null

    /** Ustawiane przez aktywność: wybór pliku do załącznika. */
    var pickFiles: ((Intent, ValueCallback<Array<Uri>>) -> Unit)? = null

    /** Otwarte skrzynki, ostatnio używana na końcu. */
    private val live = LinkedHashMap<String, WebView>()

    private fun profileName(id: String) = PREFIX + id.replace(Regex("[^A-Za-z0-9_-]"), "_")

    fun cookies(account: Account): CookieManager =
        ProfileStore.getInstance().getOrCreateProfile(profileName(account.id)).cookieManager

    /** Usuwa dane kont, których już nie ma. Profil użyty od startu aplikacji da się usunąć dopiero po jej restarcie. */
    fun cleanProfiles(accounts: List<Account>) {
        if (!supported) return
        val keep = accounts.map { profileName(it.id) }.toSet()
        val store = ProfileStore.getInstance()
        for (name in store.allProfileNames) {
            if (!name.startsWith(PREFIX) || name in keep) continue
            runCatching { store.deleteProfile(name) }.onFailure {
                store.getProfile(name)?.run {
                    cookieManager.removeAllCookies(null)
                    webStorage.deleteAllData()
                }
            }
        }
    }

    fun open(account: Account): WebView {
        live.remove(account.id)?.let {
            live[account.id] = it
            return it
        }
        val view = create(account, account.desktopSite, activity ?: app)
        view.webViewClient = MailClient(account)
        view.webChromeClient = MailChrome(account)
        view.setDownloadListener { url, ua, disposition, mime, _ -> download(account, url, ua, disposition, mime) }
        view.loadUrl(account.url)
        live[account.id] = view
        while (live.size > MAX_LIVE) close(live.keys.first())
        return view
    }

    fun peekLive(id: String): WebView? = live[id]

    fun close(id: String) {
        live.remove(id)?.let {
            (it.parent as? android.view.ViewGroup)?.removeView(it)
            it.destroy()
        }
    }

    fun closeAll() = live.keys.toList().forEach(::close)

    /** Zamyka skrzynki, których nie widać (gdy brakuje pamięci). */
    fun trim(visible: String?) = live.keys.filter { it != visible }.forEach(::close)

    @SuppressLint("SetJavaScriptEnabled")
    fun create(account: Account, desktop: Boolean, context: Context = app): WebView = WebView(context).apply {
        // Profil musi być ustawiony przed jakimkolwiek innym użyciem widoku.
        WebViewCompat.setProfile(this, profileName(account.id))
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setSupportMultipleWindows(true)
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        asBrowser(settings, desktop)
        cookies(account).setAcceptThirdPartyCookies(this, true) // Logowanie Microsoft i Google przechodzi przez kilka domen.
    }

    /** Strony dostają zwykłą przeglądarkę Chrome, tak samo jak w wersji na Windows. */
    private fun asBrowser(settings: WebSettings, desktop: Boolean) {
        val ua = browserUserAgent(WebSettings.getDefaultUserAgent(app), desktop)
        settings.userAgentString = ua
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) return
        val current = WebSettingsCompat.getUserAgentMetadata(settings)
        val brands = current.brandVersionList.map { b ->
            if (b.brand != "Android WebView") b
            else UserAgentMetadata.BrandVersion.Builder(b).setBrand("Google Chrome").build()
        }
        val meta = UserAgentMetadata.Builder(current).setBrandVersionList(brands).setMobile(!desktop)
        if (desktop) meta.setPlatform("Windows").setPlatformVersion("15.0.0").setModel("")
        WebSettingsCompat.setUserAgentMetadata(settings, meta.build())
    }

    private fun external(url: String) {
        try {
            app.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            // Brak aplikacji dla tego adresu.
        }
    }

    private fun download(account: Account, url: String, ua: String, disposition: String?, mime: String?) {
        if (hostOf(url) == null) return
        val name = URLUtil.guessFileName(url, disposition, mime)
        val request = DownloadManager.Request(url.toUri())
            .setTitle(name)
            .setMimeType(mime)
            .addRequestHeader("User-Agent", ua)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        cookies(account).getCookie(url)?.let { request.addRequestHeader("Cookie", it) }
        (app.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
    }

    private inner class MailClient(private val account: Account) : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val scheme = request.url.scheme?.lowercase()
            if (scheme == "https" || scheme == "http") return false // Logowanie uczelni bywa na jej własnej domenie.
            if (scheme in listOf("mailto", "tel", "sms", "geo")) external(request.url.toString())
            return true // intent:// i podobne: strony próbują otworzyć własne aplikacje.
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (account.provider == Provider.GMAIL && hostOf(url) == "mail.google.com") app.checker.checkSoon(account.id)
        }

        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
            close(account.id)
            app.checker.viewLost(account.id)
            return true
        }
    }

    private inner class MailChrome(private val account: Account) : WebChromeClient() {
        /** Linki otwierane w nowym oknie: poczta i logowanie zostają tutaj, reszta idzie do przeglądarki. */
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
            if (!isUserGesture) return false
            val popup = create(account, account.desktopSite, view.context)
            var handled = false
            fun route(url: String): Boolean {
                if (handled || url == "about:blank") return handled
                handled = true
                if (hostOf(url) != null) {
                    val target = externalTarget(url, account)
                    if (target != null) external(target) else view.loadUrl(url)
                }
                popup.stopLoading()
                popup.post { popup.destroy() }
                return true
            }
            popup.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) = route(request.url.toString())
                override fun onPageStarted(v: WebView, url: String, favicon: android.graphics.Bitmap?) {
                    route(url)
                }
            }
            (resultMsg.obj as WebView.WebViewTransport).webView = popup
            resultMsg.sendToTarget()
            return true
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            val pick = pickFiles ?: return false
            val intent = params.createIntent()
            if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            pick(intent, callback)
            return true
        }
    }

    private companion object {
        const val PREFIX = "acc_"
        const val MAX_LIVE = 3
    }
}
