package pl.nimo.mailowo

import android.graphics.BitmapFactory
import android.text.format.DateFormat
import android.util.Base64
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.graphics.toColorInt
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import java.util.Date

/** Kolory jak w wersji na Windows (src/renderer/src/styles.css). */
private val DarkColors = darkColorScheme(
    primary = Color(0xFF00AAFF), onPrimary = Color(0xFF00202F),
    background = Color(0xFF101010), onBackground = Color(0xFFF0F0F0),
    surface = Color(0xFF101010), onSurface = Color(0xFFF0F0F0),
    surfaceContainer = Color(0xFF181818), surfaceContainerHigh = Color(0xFF222222), surfaceContainerHighest = Color(0xFF282828),
    surfaceVariant = Color(0xFF222222), onSurfaceVariant = Color(0xFFA0A0A0),
    secondaryContainer = Color(0xFF00405F), onSecondaryContainer = Color(0xFFF0F0F0),
    outline = Color(0xFF5A5A5A), outlineVariant = Color(0xFF444444),
    error = Color(0xFFF14725),
)
private val LightColors = lightColorScheme(
    primary = Color(0xFF0D6FB1), onPrimary = Color.White,
    background = Color(0xFFF4F6F8), onBackground = Color(0xFF101010),
    surface = Color(0xFFF4F6F8), onSurface = Color(0xFF101010),
    surfaceContainer = Color.White, surfaceContainerHigh = Color.White, surfaceContainerHighest = Color(0xFFE8EBEF),
    surfaceVariant = Color(0xFFE8EBEF), onSurfaceVariant = Color(0xFF606060),
    secondaryContainer = Color(0xFFCDEBFA), onSecondaryContainer = Color(0xFF101010),
    outline = Color(0xFFA0A6AD), outlineVariant = Color(0xFFC4CAD1),
    error = Color(0xFFC73414),
)
private val Badge = Color(0xFFF14725)

@Composable
fun MailowoUi(app: App, activity: MainActivity) {
    val state by app.store.state.collectAsStateWithLifecycle()
    val text = remember(state.settings.language) { Strings(state.settings.language == "pl") }
    val dark = when (state.settings.theme) {
        "light" -> false
        "system" -> isSystemInDarkTheme()
        else -> true
    }
    SideEffect {
        WindowCompat.getInsetsController(activity.window, activity.window.decorView).run {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }
    LaunchedEffect(state.accounts.isNotEmpty()) {
        if (state.accounts.isNotEmpty() && !Notifier.allowed(activity)) activity.askForNotifications()
    }
    MaterialTheme(colorScheme = if (dark) DarkColors else LightColors) {
        when (val screen = activity.screen) {
            Screen.Settings -> SettingsScreen(app, activity, state, text)
            is Screen.Edit -> EditScreen(app, activity, state.accounts.firstOrNull { it.id == screen.id }, text)
            else -> MainScreen(app, activity, state, text, state.accounts.firstOrNull { it.id == (screen as? Screen.Mailbox)?.id })
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MainScreen(app: App, activity: MainActivity, state: State, text: Strings, current: Account?) {
    BackHandler(enabled = current != null) {
        val view = current?.let { app.web.peekLive(it.id) }
        if (view != null && view.canGoBack()) view.goBack() else activity.go(Screen.Home)
    }
    Scaffold(
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
                title = {
                    Column {
                        Text(current?.name ?: "Mailowo", fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 20.sp)
                        val unread = if (current != null) state.inbox(current.id).unread else state.totalUnread.takeIf { state.accounts.isNotEmpty() }
                        if (unread != null) {
                            Text(text.unread(unread), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                },
                actions = {
                    if (state.checking) {
                        CircularProgressIndicator(Modifier.padding(12.dp).size(24.dp).semantics { contentDescription = text.checking }, strokeWidth = 2.dp)
                    } else if (state.accounts.isNotEmpty()) {
                        IconButton(onClick = { app.scope.launch { app.checker.checkAll() } }) {
                            Icon(painterResource(R.drawable.ic_refresh), text.refresh)
                        }
                    }
                    if (current != null) MailboxMenu(app, activity, current, text)
                    else IconButton(onClick = { activity.go(Screen.Settings) }) { Icon(painterResource(R.drawable.ic_settings), text.settings) }
                },
            )
        },
        bottomBar = { if (state.accounts.isNotEmpty()) AccountBar(activity, state, text, current?.id) },
    ) { padding ->
        val inside = Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)
        when {
            !app.web.supported -> Message(inside, text.webViewTooOld)
            current != null -> Mailbox(app, current, inside.imePadding())
            state.accounts.isEmpty() -> Empty(activity, text, inside)
            else -> PullToRefreshBox(isRefreshing = false, onRefresh = { app.scope.launch { app.checker.checkAll() } }, modifier = inside) {
                Overview(app, activity, state, text)
            }
        }
    }
}

@Composable
private fun Mailbox(app: App, account: Account, modifier: Modifier) {
    val lost by app.checker.lostViews.collectAsStateWithLifecycle()
    key(account.id, account.desktopSite, account.url, lost) {
        AndroidView(
            modifier = modifier,
            factory = { context ->
                FrameLayout(context).apply {
                    val view = app.web.open(account)
                    (view.parent as? ViewGroup)?.removeView(view)
                    addView(view, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
                }
            },
            onRelease = { it.removeAllViews() },
        )
    }
}

@Composable
private fun MailboxMenu(app: App, activity: MainActivity, account: Account, text: Strings) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) { Icon(painterResource(R.drawable.ic_more), text.menu) }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(text.reload) }, onClick = {
                open = false
                app.web.peekLive(account.id)?.loadUrl(account.url)
            })
            DropdownMenuItem(text = { Text((if (account.desktopSite) "✓ " else "") + text.desktopSite) }, onClick = {
                open = false
                app.web.close(account.id)
                app.store.update { s -> s.copy(accounts = s.accounts.map { if (it.id == account.id) it.copy(desktopSite = !it.desktopSite) else it }) }
            })
            DropdownMenuItem(text = { Text(text.edit) }, onClick = {
                open = false
                activity.go(Screen.Edit(account.id))
            })
            DropdownMenuItem(text = { Text(text.settings) }, onClick = {
                open = false
                activity.go(Screen.Settings)
            })
        }
    }
}

@Composable
private fun AccountBar(activity: MainActivity, state: State, text: Strings, currentId: String?) {
    LazyRow(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer).navigationBarsPadding(),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            BarItem(currentId == null, text.all, state.totalUnread, { activity.go(Screen.Home) }) {
                Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceVariant), Alignment.Center) {
                    Icon(painterResource(R.drawable.ic_notification), null, tint = MaterialTheme.colorScheme.onSurface)
                }
            }
        }
        items(state.accounts, key = { it.id }) { a ->
            BarItem(currentId == a.id, a.name, state.inbox(a.id).unread ?: 0, { activity.go(Screen.Mailbox(a.id)) }) { Avatar(a, 44.dp) }
        }
    }
}

@Composable
private fun BarItem(selected: Boolean, label: String, unread: Int, onClick: () -> Unit, icon: @Composable () -> Unit) {
    Column(
        Modifier.width(64.dp).clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            val ring = if (selected) MaterialTheme.colorScheme.primary else Color.Transparent
            Box(Modifier.border(2.dp, ring, RoundedCornerShape(15.dp)).padding(4.dp)) { icon() }
            if (unread > 0) UnreadBadge(unread, Modifier.offset(x = 4.dp))
        }
        Text(
            label, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun UnreadBadge(n: Int, modifier: Modifier = Modifier) {
    Box(modifier.clip(CircleShape).background(Badge).padding(horizontal = 6.dp, vertical = 1.dp), Alignment.Center) {
        Text(if (n > 99) "99+" else "$n", color = Color.White, fontSize = 11.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun Avatar(account: Account, size: Dp) {
    val image = remember(account.icon) {
        account.icon?.substringAfter("base64,", "")?.takeIf { it.isNotEmpty() }?.let { data ->
            runCatching { Base64.decode(data, Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) } }.getOrNull()
        }?.asImageBitmap()
    }
    val shape = RoundedCornerShape(12.dp)
    if (image != null) {
        Image(image, null, Modifier.size(size).clip(shape))
    } else {
        Box(Modifier.size(size).clip(shape).background(Color(account.color.toColorInt())), Alignment.Center) {
            Text(account.initials, color = Color.White, fontWeight = FontWeight.Bold, fontSize = (size.value * 0.38f).sp)
        }
    }
}

/** Nowe wiadomości ze wszystkich kont na jednym ekranie. */
@Composable
private fun Overview(app: App, activity: MainActivity, state: State, text: Strings) {
    val context = LocalContext.current
    val update by app.updater.state.collectAsStateWithLifecycle()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (update.available != null) item(key = "update") {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.secondaryContainer).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) { UpdateDetails(app, activity, update, text) }
        }
        items(state.accounts, key = { it.id }) { a ->
            val inbox = state.inbox(a.id)
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainer)
                    .clickable { activity.go(Screen.Mailbox(a.id)) }.padding(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Avatar(a, 40.dp)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(a.name, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            when {
                                inbox.signedOut -> text.signIn
                                inbox.unread == null -> text.notChecked
                                inbox.unread == 0 -> text.noUnread
                                else -> text.checkedAt(DateFormat.getTimeFormat(context).format(Date(inbox.checkedAt)))
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (inbox.signedOut) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if ((inbox.unread ?: 0) > 0) UnreadBadge(inbox.unread!!)
                }
                inbox.mails.take(3).forEach { m ->
                    Spacer(Modifier.height(10.dp))
                    Text(m.author, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        m.title.ifEmpty { text.noSubject }, style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        item {
            OutlinedButton(onClick = { activity.go(Screen.Edit(null)) }, Modifier.fillMaxWidth()) {
                Icon(painterResource(R.drawable.ic_add), null)
                Spacer(Modifier.width(8.dp))
                Text(text.addAccount)
            }
        }
    }
}

@Composable
private fun Empty(activity: MainActivity, text: Strings, modifier: Modifier) {
    Column(modifier.padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text(text.emptyTitle, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
        Text(text.emptyBody, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        Button(onClick = { activity.go(Screen.Settings) }) { Text(text.connectSync) }
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = { activity.go(Screen.Edit(null)) }) { Text(text.addAccount) }
    }
}

@Composable
private fun Message(modifier: Modifier, message: String) {
    Box(modifier.padding(32.dp), Alignment.Center) { Text(message, textAlign = TextAlign.Center) }
}
