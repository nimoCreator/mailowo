package pl.nimo.mailowo

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.graphics.toColorInt

object Notifier {
    private const val CHANNEL = "mail"
    private const val ID = 1
    const val EXTRA_ACCOUNT = "account"

    fun createChannel(app: App) {
        val name = Strings(app.store.state.value.settings.language == "pl").newMail
        app.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT))
    }

    fun allowed(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun newMail(app: App, account: Account, new: NewMail, state: State) {
        val text = Strings(state.settings.language == "pl")
        val unread = state.inbox(account.id).unread ?: new.added
        val single = new.mails.singleOrNull()
        val title = single?.author ?: if (new.added == 1) text.newMail else text.newMails(new.added)
        val lines = new.mails.take(5).map { "${it.author}: ${it.title.ifEmpty { text.noSubject }}" }
        val body = single?.title?.ifEmpty { text.noSubject } ?: lines.firstOrNull() ?: text.unread(unread)
        val style = when {
            single != null -> NotificationCompat.BigTextStyle().bigText(listOf(body, single.summary).filter { it.isNotEmpty() }.joinToString("\n"))
            lines.isNotEmpty() -> NotificationCompat.InboxStyle().also { s -> lines.forEach(s::addLine) }
            else -> null
        }
        post(app, account.id, base(app, account.id, title, body).setSubText(account.name).setNumber(unread).setColor(account.color.toColorInt()).setStyle(style).build())
    }

    fun test(app: App) {
        val text = Strings(app.store.state.value.settings.language == "pl")
        post(app, "test", base(app, null, "Mailowo", text.testBody).build())
    }

    /** O każdej nowej wersji najwyżej raz. */
    fun update(app: App, update: Update) {
        val prefs = app.getSharedPreferences("updates", Context.MODE_PRIVATE)
        if (prefs.getString("notified", null) == update.version) return
        val text = Strings(app.store.state.value.settings.language == "pl")
        post(app, "update", base(app, null, text.updateAvailable(update.version), text.updateTap).setCategory(null).build())
        prefs.edit { putString("notified", update.version) }
    }

    fun cancel(app: App, account: Account) = NotificationManagerCompat.from(app).cancel(account.id, ID)

    private fun base(app: App, accountId: String?, title: String, body: String): NotificationCompat.Builder {
        val intent = Intent(app, MainActivity::class.java)
            .setAction("open:$accountId") // Osobna akcja, żeby konta nie dzieliły jednego PendingIntent.
            .putExtra(EXTRA_ACCOUNT, accountId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return NotificationCompat.Builder(app, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_EMAIL)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(app, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }

    private fun post(app: App, tag: String, n: Notification) {
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        NotificationManagerCompat.from(app).notify(tag, ID, n)
    }
}
