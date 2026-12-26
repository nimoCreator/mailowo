package pl.nimo.mailowo

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES
import android.util.Log
import androidx.core.content.IntentCompat
import androidx.core.net.toUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class UpdateState(
    val available: Update? = null,
    val busy: Boolean = false,
    /** Ostatnie sprawdzenie się udało i nie ma nic nowszego. */
    val latest: Boolean = false,
    val failed: Boolean = false,
)

/** Aktualizacje z publicznego repozytorium wydań. Android przyjmie tylko plik z tym samym podpisem co zainstalowany. */
class Updater(private val app: App) {
    private val flow = MutableStateFlow(UpdateState())
    val state: StateFlow<UpdateState> = flow
    private var checkedAt = 0L

    /** Bez force najwyżej raz na kilka godzin. */
    suspend fun check(force: Boolean = false): Update? {
        val now = System.currentTimeMillis()
        if (flow.value.busy || (!force && now - checkedAt < CHECK_EVERY_MS)) return flow.value.available
        flow.value = flow.value.copy(busy = true, failed = false)
        try {
            val found = withContext(Dispatchers.IO) {
                findUpdate(JSONArray(open(RELEASES).use { it.readBytes().decodeToString() }), BuildConfig.VERSION_NAME)
            }
            checkedAt = now
            flow.value = UpdateState(available = found, latest = found == null)
        } catch (e: Exception) {
            Log.w(TAG, "update check failed: $e")
            flow.value = flow.value.copy(busy = false, failed = true)
        }
        return flow.value.available
    }

    /** Pobiera i instaluje. Za pierwszym razem Android prosi o zgodę na instalowanie przez Mailowo. */
    suspend fun install(activity: MainActivity) {
        val update = flow.value.available ?: return
        if (flow.value.busy) return
        if (!app.packageManager.canRequestPackageInstalls()) {
            activity.startActivity(Intent(ACTION_MANAGE_UNKNOWN_APP_SOURCES, "package:${app.packageName}".toUri()))
            return
        }
        flow.value = flow.value.copy(busy = true, failed = false)
        try {
            withContext(Dispatchers.IO) {
                val file = download(update)
                try {
                    installFile(file)
                } finally {
                    file.delete()
                }
            }
        } catch (e: Exception) {
            finished(e.toString())
        }
    }

    /** Wynik instalacji; po udanej system sam zamyka starą wersję. */
    fun finished(error: String?) {
        if (error != null) Log.w(TAG, "update failed: $error")
        flow.value = flow.value.copy(busy = false, failed = error != null)
    }

    private fun download(update: Update): File {
        val file = File(app.cacheDir, "update.apk")
        val sha = MessageDigest.getInstance("SHA-256")
        open(update.url).use { input ->
            file.outputStream().use { out ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    sha.update(buffer, 0, n)
                    out.write(buffer, 0, n)
                }
            }
        }
        val actual = sha.digest().joinToString("") { "%02x".format(it) }
        if (file.length() != update.size || (update.sha256 != null && !update.sha256.equals(actual, true))) {
            file.delete()
            throw IOException("incomplete download")
        }
        return file
    }

    fun installFile(file: File) {
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(app.packageName)
            // Android 12+ może zaktualizować aplikację, która instaluje samą siebie, bez okna z pytaniem.
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("mailowo.apk", 0, file.length()).use { out ->
                file.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val intent = Intent(app, InstallReceiver::class.java).setPackage(app.packageName)
            // System dopisuje wynik do tego Intentu, więc musi być zmienny.
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            session.commit(PendingIntent.getBroadcast(app, id, intent, flags).intentSender)
        }
    }

    private fun open(url: String): java.io.InputStream {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.setRequestProperty("User-Agent", "Mailowo")
        if (c.responseCode != 200) {
            c.disconnect()
            throw IOException("HTTP ${c.responseCode}")
        }
        return c.inputStream
    }

    private companion object {
        const val TAG = "Mailowo"
        const val RELEASES = "https://api.github.com/repos/nimoCreator/mailowo-releases/releases?per_page=50"
        const val CHECK_EVERY_MS = 6 * 60 * 60_000L
    }
}

class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext as App
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                app.updater.finished(null)
                if (confirm != null) app.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> app.updater.finished(null)
            else -> app.updater.finished(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "unknown")
        }
    }
}
