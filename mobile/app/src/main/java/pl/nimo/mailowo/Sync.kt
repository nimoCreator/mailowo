package pl.nimo.mailowo

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

enum class SyncResult { OK, NO_DATA, BAD_TOKEN, OFFLINE }

/** Pobiera listę kont z prywatnego Gista, który zapisuje Mailowo na komputerze. Telefon nic tam nie zapisuje. */
class Sync(private val store: Store) {
    private class BadToken : IOException()

    suspend fun connect(token: String): SyncResult = run(token.trim(), connecting = true)

    suspend fun pull(): SyncResult = store.token?.let { run(it, connecting = false) } ?: SyncResult.BAD_TOKEN

    fun disconnect() {
        store.token = null
        // Konta zostają na telefonie jako lokalne.
        store.update { s -> s.copy(syncUser = null, accounts = s.accounts.map { it.copy(synced = false) }) }
    }

    private suspend fun run(token: String, connecting: Boolean): SyncResult = withContext(Dispatchers.IO) {
        try {
            val payload = findPayload(token) ?: return@withContext SyncResult.NO_DATA
            val user = if (connecting) JSONObject(get("$API/user", token)).getString("login") else null
            if (connecting) store.token = token
            store.update { s ->
                s.copy(
                    accounts = mergeAccounts(s.accounts, payload.accounts),
                    settings = if (!connecting) s.settings else s.settings.copy(
                        theme = payload.theme ?: s.settings.theme,
                        language = payload.language ?: s.settings.language,
                    ),
                    syncUser = user ?: s.syncUser,
                )
            }
            SyncResult.OK
        } catch (_: BadToken) {
            SyncResult.BAD_TOKEN
        } catch (_: Exception) {
            SyncResult.OFFLINE
        }
    }

    private fun findPayload(token: String): SyncPayload? {
        for (page in 1..10) {
            val list = JSONArray(get("$API/gists?per_page=100&page=$page", token))
            for (i in 0 until list.length()) {
                val gist = list.getJSONObject(i)
                if (!gist.getJSONObject("files").has(SYNC_FILE)) continue
                val file = JSONObject(get("$API/gists/${gist.getString("id")}", token)).getJSONObject("files").getJSONObject(SYNC_FILE)
                val content = if (file.optBoolean("truncated")) get(file.getString("raw_url"), null) else file.getString("content")
                return parseSyncPayload(content)
            }
            if (list.length() < 100) break
        }
        return null
    }

    private fun get(url: String, token: String?): String {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 15_000
            c.readTimeout = 20_000
            c.setRequestProperty("User-Agent", "Mailowo")
            if (token != null) {
                c.setRequestProperty("Accept", "application/vnd.github+json")
                c.setRequestProperty("Authorization", "Bearer $token")
            }
            if (c.responseCode == 401 || c.responseCode == 403 || c.responseCode == 404) throw BadToken()
            if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().readText()
        } finally {
            c.disconnect()
        }
    }

    private companion object {
        const val API = "https://api.github.com"
    }
}
