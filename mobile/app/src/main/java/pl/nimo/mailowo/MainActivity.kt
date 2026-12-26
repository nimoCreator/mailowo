package pl.nimo.mailowo

import android.Manifest
import android.app.Activity
import android.content.ComponentCallbacks2
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

sealed interface Screen {
    data object Home : Screen
    data object Settings : Screen
    data class Mailbox(val id: String) : Screen
    /** id == null: nowe konto. */
    data class Edit(val id: String?) : Screen
}

class MainActivity : ComponentActivity() {
    private val app get() = application as App
    private var files: ValueCallback<Array<Uri>>? = null

    var screen by mutableStateOf<Screen>(Screen.Home)
        private set

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val clip = r.data?.clipData
        files?.onReceiveValue(
            if (clip != null && r.resultCode == Activity.RESULT_OK) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data),
        )
        files = null
    }
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    fun go(next: Screen) {
        screen = next
        app.checker.visibleId = (next as? Screen.Mailbox)?.id
    }

    fun askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        app.web.activity = this
        app.web.pickFiles = { intent, callback ->
            files?.onReceiveValue(null)
            files = callback
            runCatching { filePicker.launch(intent) }.onFailure {
                files = null
                callback.onReceiveValue(null)
            }
        }
        app.web.cleanProfiles(app.store.state.value.accounts)
        openFrom(intent)
        setContent { MailowoUi(app, this) }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.RESUMED) {
                if (app.store.state.value.syncUser != null) app.sync.pull()
                launch { app.checker.checkAll() }
                launch { app.updater.check() }
                while (true) {
                    delay(10_000)
                    val id = (screen as? Screen.Mailbox)?.id ?: continue
                    app.store.state.value.accounts.firstOrNull { it.id == id }?.let { app.checker.checkVisible(it) }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openFrom(intent)
    }

    private fun openFrom(intent: Intent) {
        val id = intent.getStringExtra(Notifier.EXTRA_ACCOUNT) ?: return
        if (app.store.state.value.accounts.any { it.id == id }) go(Screen.Mailbox(id))
    }

    override fun onStart() {
        super.onStart()
        app.checker.visibleId = (screen as? Screen.Mailbox)?.id
    }

    override fun onStop() {
        super.onStop()
        app.checker.visibleId = null
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) app.web.trim((screen as? Screen.Mailbox)?.id)
    }

    override fun onDestroy() {
        if (app.web.activity === this) {
            app.web.closeAll()
            app.web.activity = null
            app.web.pickFiles = null
        }
        super.onDestroy()
    }
}
