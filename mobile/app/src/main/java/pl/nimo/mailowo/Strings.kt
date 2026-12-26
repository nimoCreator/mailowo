package pl.nimo.mailowo

/** Teksty interfejsu. Język zmienia się w aplikacji, więc nie używamy zasobów systemowych. */
class Strings(private val pl: Boolean) {
    private fun t(polish: String, english: String) = if (pl) polish else english

    val all = t("Wszystkie", "All")
    val refresh = t("Odśwież wszystkie", "Refresh all")
    val settings = t("Ustawienia", "Settings")
    val back = t("Wstecz", "Back")
    val menu = t("Więcej", "More")
    val emptyTitle = t("Dodaj pierwszą skrzynkę", "Add your first mailbox")
    val emptyBody = t(
        "Możesz pobrać listę kont z Mailowo na komputerze albo dodać konto ręcznie.",
        "Bring your account list over from Mailowo on your computer, or add an account by hand.",
    )
    val addAccount = t("Dodaj konto", "Add account")
    val connectSync = t("Pobierz konta z komputera", "Get accounts from your computer")
    val signIn = t("Dotknij, aby się zalogować", "Tap to sign in")
    val noUnread = t("Brak nowych wiadomości", "No new messages")
    val notChecked = t("Jeszcze nie sprawdzono", "Not checked yet")
    val noSubject = t("(bez tematu)", "(no subject)")
    val newMail = t("Nowa wiadomość", "New message")
    fun newMails(n: Int) = t("Nowe wiadomości: $n", "New messages: $n")
    fun unread(n: Int) = t("Nieprzeczytane: $n", "Unread: $n")
    fun checkedAt(time: String) = t("Sprawdzono o $time", "Checked at $time")
    val checking = t("Sprawdzam…", "Checking…")

    val edit = t("Edytuj konto", "Edit account")
    val remove = t("Usuń konto", "Remove account")
    val reload = t("Przeładuj", "Reload")
    val desktopSite = t("Wersja strony na komputer", "Desktop site")
    val name = t("Nazwa", "Name")
    val url = t("Adres strony poczty", "Webmail address")
    val badUrl = t("Podaj adres zaczynający się od https://", "Enter an address that starts with https://")
    val color = t("Kolor", "Color")
    val notifyAccount = t("Powiadomienia z tego konta", "Notifications from this account")
    val save = t("Zapisz", "Save")
    val cancel = t("Anuluj", "Cancel")
    fun removeQuestion(name: String) = t("Usunąć konto „$name”?", "Remove “$name”?")
    val removeBody = t(
        "Mailowo wyloguje się z tego konta na telefonie. Poczta na serwerze zostaje bez zmian.",
        "Mailowo signs out of this account on this phone. Mail on the server is not changed.",
    )
    val syncedNote = t(
        "To konto pochodzi z komputera. Nazwę, ikonkę i kolejność zmienisz w Mailowo na komputerze.",
        "This account comes from your computer. Change its name, icon and order in Mailowo there.",
    )

    fun provider(p: Provider) = when (p) {
        Provider.GMAIL -> "Gmail"
        Provider.OUTLOOK_WORK -> t("Outlook (praca lub szkoła)", "Outlook (work or school)")
        Provider.OUTLOOK_PERSONAL -> "Outlook.com / Hotmail"
        Provider.CUSTOM -> t("Inna poczta (adres WWW)", "Other mail (web address)")
    }

    val notifications = t("Powiadomienia", "Notifications")
    val notificationsOn = t("Powiadamiaj o nowych mailach", "Notify me about new mail")
    val notificationsHint = t(
        "Mailowo sprawdza pocztę w tle mniej więcej co 15 minut. Android może to opóźnić, gdy telefon długo leży.",
        "Mailowo checks mail in the background about every 15 minutes. Android can delay this when the phone is idle.",
    )
    val notificationsBlocked = t("Powiadomienia są zablokowane w systemie", "Notifications are blocked by the system")
    val openSystem = t("Otwórz ustawienia systemu", "Open system settings")
    val battery = t("Wyłącz oszczędzanie baterii dla Mailowo", "Turn off battery saving for Mailowo")
    val test = t("Wyślij testowe powiadomienie", "Send a test notification")
    val testBody = t("Tak będą wyglądać powiadomienia o nowej poczcie.", "This is what new mail notifications look like.")

    val sync = t("Konta z komputera", "Accounts from your computer")
    val syncHint = t(
        "Wklej ten sam token GitHub (z uprawnieniem „gist”), którego używasz w Mailowo na komputerze w Ustawienia → Synchronizacja. Hasła i logowania się nie przenoszą, więc zalogujesz się na telefonie osobno.",
        "Paste the same GitHub token (with the “gist” scope) that you use in Mailowo on your computer under Settings → Sync. Passwords and sign-ins are not copied, so you sign in on the phone separately.",
    )
    val token = t("Token GitHub", "GitHub token")
    val connect = t("Połącz", "Connect")
    val disconnect = t("Rozłącz", "Disconnect")
    val syncNow = t("Pobierz teraz", "Sync now")
    fun syncedAs(user: String) = t("Połączono jako $user", "Connected as $user")
    val syncNoData = t(
        "Na tym koncie GitHub nie ma jeszcze danych Mailowo. Najpierw włącz synchronizację na komputerze.",
        "This GitHub account has no Mailowo data yet. Turn on sync on your computer first.",
    )
    val syncBadToken = t("GitHub odrzucił ten token.", "GitHub rejected this token.")
    val syncOffline = t("Nie udało się połączyć z GitHubem.", "Could not reach GitHub.")

    val appearance = t("Wygląd", "Appearance")
    val dark = t("Ciemny", "Dark")
    val light = t("Jasny", "Light")
    val system = t("Systemowy", "System")
    val language = t("Język", "Language")
    val version = t("Wersja", "Version")
    fun updateAvailable(v: String) = t("Jest nowa wersja $v", "Version $v is available")
    val updateTap = t("Dotknij, aby zaktualizować Mailowo.", "Tap to update Mailowo.")
    val updateNow = t("Zaktualizuj", "Update")
    val updating = t("Pobieram…", "Downloading…")
    val updateCheck = t("Sprawdź aktualizacje", "Check for updates")
    val updateLatest = t("Masz najnowszą wersję.", "You have the latest version.")
    val updateFailed = t("Nie udało się. Spróbuj ponownie później.", "That didn’t work. Try again later.")
    val webViewTooOld = t(
        "Zaktualizuj „Android System WebView” w Sklepie Play. Ta wersja nie pozwala na kilka osobnych logowań.",
        "Update “Android System WebView” in the Play Store. This version cannot keep several sign-ins apart.",
    )
}
