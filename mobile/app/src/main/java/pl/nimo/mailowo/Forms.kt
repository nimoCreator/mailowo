package pl.nimo.mailowo

import android.content.Intent
import android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS
import android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS
import android.provider.Settings.EXTRA_APP_PACKAGE
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.graphics.toColorInt
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FormScreen(title: String, text: Strings, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    BackHandler(onBack = onBack)
    Scaffold(
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
                title = { Text(title, fontWeight = FontWeight.Bold) },
                navigationIcon = { IconButton(onClick = onBack) { Icon(painterResource(R.drawable.ic_back), text.back) } },
            )
        },
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = content,
        )
    }
}

@Composable
private fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainer).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, fontWeight = FontWeight.Bold)
        content()
    }
}

@Composable
private fun Hint(s: String) = Text(s, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onChange(!checked) }, verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f).padding(end = 12.dp))
        Switch(checked, onCheckedChange = onChange)
    }
}

@Composable
private fun Choice(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        options.forEach { (value, label) -> FilterChip(value == selected, onClick = { onSelect(value) }, label = { Text(label) }) }
    }
}

@Composable
fun SettingsScreen(app: App, activity: MainActivity, state: State, text: Strings) {
    fun set(change: (Settings) -> Settings) = app.store.update { it.copy(settings = change(it.settings)) }

    FormScreen(text.settings, text, onBack = { activity.go(Screen.Home) }) {
        SyncSection(app, activity, state, text)
        Section(text.notifications) {
            Toggle(text.notificationsOn, state.settings.notifications) { on -> set { it.copy(notifications = on) } }
            Hint(text.notificationsHint)
            if (!Notifier.allowed(activity)) {
                Text(text.notificationsBlocked, color = MaterialTheme.colorScheme.error)
                OutlinedButton(onClick = {
                    activity.startActivity(Intent(ACTION_APP_NOTIFICATION_SETTINGS).putExtra(EXTRA_APP_PACKAGE, activity.packageName))
                }) { Text(text.openSystem) }
            }
            OutlinedButton(onClick = { Notifier.test(app) }) { Text(text.test) }
            OutlinedButton(onClick = { runCatching { activity.startActivity(Intent(ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) } }) { Text(text.battery) }
        }
        Section(text.appearance) {
            Choice(listOf("dark" to text.dark, "light" to text.light, "system" to text.system), state.settings.theme) { v -> set { it.copy(theme = v) } }
        }
        Section(text.language) {
            Choice(listOf("pl" to "Polski", "en" to "English"), state.settings.language) { v -> set { it.copy(language = v) } }
        }
        val update by app.updater.state.collectAsStateWithLifecycle()
        Section("${text.version} ${BuildConfig.VERSION_NAME}") {
            if (update.available != null) {
                UpdateDetails(app, activity, update, text)
            } else {
                if (update.latest) Hint(text.updateLatest)
                if (update.failed) Hint(text.updateFailed)
                OutlinedButton(enabled = !update.busy, onClick = { app.scope.launch { app.updater.check(force = true) } }) { Text(text.updateCheck) }
            }
        }
    }
}

@Composable
fun UpdateDetails(app: App, activity: MainActivity, update: UpdateState, text: Strings) {
    val available = update.available ?: return
    Text(text.updateAvailable(available.version), fontWeight = FontWeight.Bold)
    if (available.notes.isNotEmpty()) Hint(available.notes)
    if (update.failed) Text(text.updateFailed, color = MaterialTheme.colorScheme.error)
    Button(enabled = !update.busy, onClick = { app.scope.launch { app.updater.install(activity) } }) {
        Text(if (update.busy) text.updating else text.updateNow)
    }
}

@Composable
private fun SyncSection(app: App, activity: MainActivity, state: State, text: Strings) {
    var token by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<SyncResult?>(null) }

    fun run(action: suspend () -> SyncResult) {
        busy = true
        error = null
        app.scope.launch {
            val result = action()
            busy = false
            if (result == SyncResult.OK) {
                token = ""
                app.web.cleanProfiles(app.store.state.value.accounts)
                launch { app.checker.checkAll() }
            } else {
                error = result
            }
        }
    }

    Section(text.sync) {
        if (state.syncUser == null) {
            Hint(text.syncHint)
            OutlinedTextField(
                token, { token = it }, Modifier.fillMaxWidth(), label = { Text(text.token) }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
            )
            Button(enabled = token.isNotBlank() && !busy, onClick = {
                run { app.sync.connect(token).also { if (it == SyncResult.OK) activity.go(Screen.Home) } }
            }) { Text(text.connect) }
        } else {
            Text(text.syncedAs(state.syncUser))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = !busy, onClick = { run { app.sync.pull() } }) { Text(text.syncNow) }
                OutlinedButton(enabled = !busy, onClick = { app.sync.disconnect() }) { Text(text.disconnect) }
            }
        }
        val message = when (error) {
            SyncResult.NO_DATA -> text.syncNoData
            SyncResult.BAD_TOKEN -> text.syncBadToken
            SyncResult.OFFLINE -> text.syncOffline
            else -> null
        }
        if (message != null) Text(message, color = MaterialTheme.colorScheme.error)
    }
}

@Composable
fun EditScreen(app: App, activity: MainActivity, existing: Account?, text: Strings) {
    var provider by remember { mutableStateOf(existing?.provider ?: Provider.GMAIL) }
    var name by remember { mutableStateOf(existing?.name ?: "") }
    var url by remember { mutableStateOf(existing?.url ?: "") }
    var color by remember { mutableStateOf(existing?.color ?: Provider.GMAIL.color) }
    var notify by remember { mutableStateOf(existing?.notify ?: true) }
    var badUrl by remember { mutableStateOf(false) }
    var confirmRemove by remember { mutableStateOf(false) }
    val fromSync = existing?.synced == true
    fun leave() = activity.go(existing?.let { Screen.Mailbox(it.id) } ?: Screen.Home)

    fun save() {
        val address = if (provider == Provider.CUSTOM) url.trim().let { if ("://" in it) it else "https://$it" } else existing?.url ?: provider.url
        if (hostOf(address) == null || !address.startsWith("https://")) {
            badUrl = true
            return
        }
        val id = existing?.id ?: UUID.randomUUID().toString()
        val account = (existing ?: Account(id, provider, "", address, color)).copy(
            name = name.trim().ifEmpty { if (provider == Provider.CUSTOM) hostOf(address)!! else text.provider(provider) },
            url = address, color = color, notify = notify,
        )
        if (existing != null && existing.url != address) app.web.close(id)
        app.store.update { s -> s.copy(accounts = if (existing == null) s.accounts + account else s.accounts.map { if (it.id == id) account else it }) }
        activity.go(Screen.Mailbox(id))
    }

    FormScreen(if (existing == null) text.addAccount else text.edit, text, onBack = ::leave) {
        if (fromSync) {
            Text(existing.name, style = MaterialTheme.typography.titleLarge)
            Hint(text.syncedNote)
            return@FormScreen
        }
        if (existing == null) {
            Provider.entries.forEach { p ->
                FilterChip(provider == p, onClick = {
                    provider = p
                    color = p.color
                }, label = { Text(text.provider(p)) })
            }
        }
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text(text.name) }, singleLine = true)
        if (provider == Provider.CUSTOM) {
            OutlinedTextField(
                url, { url = it; badUrl = false }, Modifier.fillMaxWidth(), label = { Text(text.url) }, singleLine = true, isError = badUrl,
                supportingText = if (badUrl) ({ Text(text.badUrl) }) else null,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
            )
        }
        Text(text.color)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            COLORS.forEach { c ->
                val ring = if (c == color) MaterialTheme.colorScheme.onSurface else Color.Transparent
                Box(Modifier.size(36.dp).border(2.dp, ring, CircleShape).padding(5.dp).clip(CircleShape).background(Color(c.toColorInt())).clickable { color = c })
            }
        }
        Toggle(text.notifyAccount, notify) { notify = it }
        Button(onClick = ::save, Modifier.fillMaxWidth()) { Text(text.save) }
        if (existing != null) {
            TextButton(onClick = { confirmRemove = true }, Modifier.fillMaxWidth()) { Text(text.remove, color = MaterialTheme.colorScheme.error) }
        }
    }

    if (confirmRemove && existing != null) {
        AlertDialog(
            onDismissRequest = { confirmRemove = false },
            title = { Text(text.removeQuestion(existing.name)) },
            text = { Text(text.removeBody) },
            confirmButton = {
                TextButton(onClick = {
                    app.web.close(existing.id)
                    Notifier.cancel(app, existing)
                    app.store.update { s -> s.copy(accounts = s.accounts - existing) }
                    app.web.cleanProfiles(app.store.state.value.accounts)
                    activity.go(Screen.Home)
                }) { Text(text.remove, color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmRemove = false }) { Text(text.cancel) } },
        )
    }
}
