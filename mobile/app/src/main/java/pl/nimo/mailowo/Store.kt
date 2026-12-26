package pl.nimo.mailowo

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class State(
    val accounts: List<Account> = emptyList(),
    val inboxes: Map<String, Inbox> = emptyMap(),
    val settings: Settings = Settings(),
    val syncUser: String? = null,
    val checking: Boolean = false,
) {
    val totalUnread get() = accounts.sumOf { inboxes[it.id]?.unread ?: 0 }
    fun inbox(id: String) = inboxes[id] ?: Inbox()
}

/** Stan aplikacji zapisany na telefonie. */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("mailowo", Context.MODE_PRIVATE)
    private val flow = MutableStateFlow(load())
    val state: StateFlow<State> = flow

    private fun load(): State {
        val accounts = Account.listFromJson(JSONArray(prefs.getString("accounts", "[]")))
        val inboxes = JSONObject(prefs.getString("inboxes", "{}")!!)
        return State(
            accounts = accounts,
            inboxes = accounts.filter { inboxes.has(it.id) }.associate { it.id to Inbox.fromJson(inboxes.getJSONObject(it.id)) },
            settings = Settings.fromJson(JSONObject(prefs.getString("settings", "{}")!!)),
            syncUser = prefs.getString("syncUser", null),
        )
    }

    @Synchronized
    fun update(change: (State) -> State) {
        val next = change(flow.value).let { s -> s.copy(inboxes = s.inboxes.filterKeys { id -> s.accounts.any { it.id == id } }) }
        flow.value = next
        prefs.edit {
            putString("accounts", JSONArray(next.accounts.map { it.toJson() }).toString())
            putString("inboxes", JSONObject(next.inboxes.mapValues { it.value.toJson() }).toString())
            putString("settings", next.settings.toJson().toString())
            putString("syncUser", next.syncUser)
        }
    }

    /** Token GitHub, zaszyfrowany kluczem z Android Keystore. */
    var token: String?
        get() = prefs.getString("token", null)?.let { runCatching { decrypt(it) }.getOrNull() }
        set(value) = prefs.edit { if (value == null) remove("token") else putString("token", encrypt(value)) }

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEY, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(
                KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
        }.generateKey()
    }

    private fun encrypt(s: String): String {
        val c = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, key()) }
        return Base64.encodeToString(c.iv + c.doFinal(s.toByteArray()), Base64.NO_WRAP)
    }

    private fun decrypt(s: String): String {
        val b = Base64.decode(s, Base64.NO_WRAP)
        val c = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12)) }
        return String(c.doFinal(b, 12, b.size - 12))
    }

    private companion object {
        const val KEY = "mailowo-token"
        const val AES = "AES/GCM/NoPadding"
    }
}
