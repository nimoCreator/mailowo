package pl.nimo.mailowo

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

/** Te same identyfikatory co w wersji na Windows (src/shared/providers.ts), bo lista kont jest wspólna. */
enum class Provider(val id: String, val url: String, val color: String, val inAppHosts: List<String>) {
    GMAIL("gmail", "https://mail.google.com/mail/u/0/", "#ea4335", listOf("google.com", "gstatic.com", "googleusercontent.com")),
    OUTLOOK_WORK("outlook-work", "https://outlook.office.com/mail/", "#0f6cbd", MICROSOFT_HOSTS),
    OUTLOOK_PERSONAL("outlook-personal", "https://outlook.live.com/mail/", "#0f6cbd", MICROSOFT_HOSTS),
    CUSTOM("custom", "", "#7c5cff", emptyList());

    val isOutlook get() = this == OUTLOOK_WORK || this == OUTLOOK_PERSONAL

    companion object {
        fun of(id: String?) = entries.firstOrNull { it.id == id } ?: CUSTOM
    }
}

private val MICROSOFT_HOSTS = listOf(
    "office.com", "office365.com", "outlook.com", "live.com", "microsoftonline.com", "microsoft.com",
    "cloud.microsoft", "microsoft365.com", "msauth.net", "msftauth.net", "sharepoint.com",
)

val COLORS = listOf("#ea4335", "#f29900", "#188038", "#0f6cbd", "#7c5cff", "#d01884", "#00838f", "#5f6368")

data class Account(
    val id: String,
    val provider: Provider,
    val name: String,
    val url: String,
    val color: String,
    /** Ikonka jako data URL, ustawiana w wersji na komputer. */
    val icon: String? = null,
    val notify: Boolean = true,
    /** Konto pochodzi z synchronizacji. Lokalne konta nie znikają, gdy nie ma ich na komputerze. */
    val synced: Boolean = false,
    /** Strona w wersji na komputer (ustawienie tylko tego telefonu). */
    val desktopSite: Boolean = false,
) {
    val initials: String
        get() {
            val words = name.trim().split(Regex("[\\s@._-]+")).filter { it.isNotEmpty() }
            return when (words.size) {
                0 -> "?"
                1 -> words[0].take(2)
                else -> "${words[0].first()}${words[1].first()}"
            }.uppercase()
        }

    fun toJson(): JSONObject = JSONObject()
        .put("id", id).put("provider", provider.id).put("name", name).put("url", url).put("color", color)
        .put("icon", icon ?: JSONObject.NULL).put("notify", notify).put("synced", synced).put("desktopSite", desktopSite)

    companion object {
        /** Zwraca null dla wpisu, którego nie da się bezpiecznie otworzyć. */
        fun fromJson(o: JSONObject): Account? {
            val id = o.optString("id")
            val url = o.optString("url")
            if (id.isBlank() || hostOf(url) == null) return null
            val provider = Provider.of(o.optString("provider"))
            return Account(
                id = id,
                provider = provider,
                name = o.optString("name").ifBlank { hostOf(url)!! },
                url = url,
                color = o.optString("color").takeIf { Regex("#[0-9a-fA-F]{6}").matches(it) } ?: provider.color,
                icon = if (o.isNull("icon")) null else o.optString("icon").takeIf { it.startsWith("data:image/") },
                notify = o.optBoolean("notify", true),
                synced = o.optBoolean("synced", false),
                desktopSite = o.optBoolean("desktopSite", false),
            )
        }

        fun listFromJson(a: JSONArray): List<Account> =
            (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let(::fromJson) }.distinctBy { it.id }
    }
}

data class Settings(
    val theme: String = "dark",
    val language: String = "pl",
    val notifications: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("theme", theme).put("language", language).put("notifications", notifications)

    companion object {
        fun fromJson(o: JSONObject) = Settings(
            theme = o.optString("theme", "dark"),
            language = o.optString("language", "pl"),
            notifications = o.optBoolean("notifications", true),
        )
    }
}

data class Mail(val author: String, val title: String, val summary: String, val issued: Long) {
    fun toJson(): JSONObject = JSONObject().put("author", author).put("title", title).put("summary", summary).put("issued", issued)

    companion object {
        fun fromJson(o: JSONObject) = Mail(o.optString("author"), o.optString("title"), o.optString("summary"), o.optLong("issued"))
    }
}

/** Ostatni znany stan skrzynki. */
data class Inbox(
    /** null = jeszcze nieznany. */
    val unread: Int? = null,
    val mails: List<Mail> = emptyList(),
    val signedOut: Boolean = false,
    val checkedAt: Long = 0,
    /** Data najnowszej wiadomości, o której użytkownik już wie. */
    val newestIssued: Long = 0,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("unread", unread ?: JSONObject.NULL).put("mails", JSONArray(mails.map { it.toJson() }))
        .put("signedOut", signedOut).put("checkedAt", checkedAt).put("newestIssued", newestIssued)

    companion object {
        fun fromJson(o: JSONObject): Inbox {
            val mails = o.optJSONArray("mails") ?: JSONArray()
            return Inbox(
                unread = if (o.isNull("unread")) null else o.optInt("unread"),
                mails = (0 until mails.length()).map { Mail.fromJson(mails.getJSONObject(it)) },
                signedOut = o.optBoolean("signedOut"),
                checkedAt = o.optLong("checkedAt"),
                newestIssued = o.optLong("newestIssued"),
            )
        }
    }
}

fun hostOf(url: String): String? = runCatching { URI(url) }.getOrNull()
    ?.takeIf { it.scheme.equals("https", true) || it.scheme.equals("http", true) }?.host?.lowercase()

fun hostMatches(host: String, domains: List<String>) = domains.any { host == it || host.endsWith(".$it") }
