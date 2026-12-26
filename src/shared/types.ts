import type { Language, MessageKey } from './i18n'
export type { Language, MessageKey }
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'dev' }
  | { state: 'checking' }
  | { state: 'latest' }
  | { state: 'downloading'; version?: string; percent?: number }
  | { state: 'ready'; version: string }
  | { state: 'error'; message: MessageKey }

export interface AppInfo {
  version: string
  lastSeenVersion: string | null
  isPackaged: boolean
}

export type ProviderId = 'gmail' | 'outlook-work' | 'outlook-personal' | 'custom'

export interface Account {
  id: string
  provider: ProviderId
  name: string
  url: string
  color: string
  /** Własna ikonka (data URL, 96×96). Ma pierwszeństwo przed awatarem. */
  icon: string | null
  /** Awatar pobrany automatycznie ze strony konta (np. Gmail). */
  avatar: string | null
  notify: boolean
  /** Logowanie Google jako Firefox (gdy zwykły tryb jest blokowany). */
  googleCompat?: boolean
  /** Gmail z kartami: licz tylko kartę „Główne”, tak jak strona Gmaila (wykrywane samo). */
  gmailPrimary?: boolean
  /** Dostęp IMAP (tylko do odczytu) dla Claude przez MCP. Hasło jest trzymane osobno, zaszyfrowane. */
  imap?: ImapConfig | null
}

export interface ImapConfig {
  host: string
  port: number
  secure: boolean
  user: string
}

export type AccountInput = Pick<Account, 'provider' | 'name' | 'url' | 'color' | 'icon' | 'notify'> & {
  imap?: ImapConfig | null
  /** Nowe hasło IMAP (puste = bez zmian). Nie trafia do pliku ustawień. */
  imapPassword?: string
  /** Zapamiętane logowanie do strony poczty (null = usuń). Trzymane zaszyfrowane, nigdy nie synchronizowane. */
  webLogin?: WebLoginInput | null
}

export interface WebLoginInput {
  user: string
  /** Puste = bez zmian. */
  password?: string
  auto: boolean
}

/** Zapamiętane logowanie widziane przez okno ustawień (bez hasła). */
export interface WebLoginInfo {
  user: string
  auto: boolean
}

export interface McpInfo {
  enabled: boolean
  running: boolean
  /** Konfiguracja do wklejenia w Claude Desktop (claude_desktop_config.json). */
  desktopConfig: string
  /** Polecenie dla Claude Code. */
  codeCommand: string
  /** Czy Claude Desktop ma już wpis Mailowo. */
  desktopInstalled: boolean
}

export interface SyncStatus {
  connected: boolean
  user: string | null
  lastSyncedAt: number | null
  busy: boolean
  error: string | null
}

export type ImapTestResult = { ok: true; mailboxes: number; unseen: number } | { ok: false; error: string }

export type Theme = 'dark' | 'light' | 'system'

export interface Settings {
  theme: Theme
  language: Language
  autostart: boolean
  closeToTray: boolean
  notifications: boolean
  /** Po ilu minutach nieużywania usypiać zakładkę (0 = nigdy). */
  sleepAfterMin: number
  /** Co ile minut sprawdzać uśpione konta. */
  checkEveryMin: number
  /** Lokalny serwer MCP dla Claude. */
  mcpEnabled: boolean
}

export type NotifyTestResult = { ok: true } | { ok: false; error: string }

export type AccountStatus = 'awake' | 'asleep' | 'loading'

export interface UiState {
  accounts: Account[]
  settings: Settings
  activeId: string | null
  unread: Record<string, number | null>
  status: Record<string, AccountStatus>
  /** Konta, których licznika nie udało się ostatnio sprawdzić. */
  failed: string[]
  /** Trwa sprawdzanie wszystkich skrzynek na życzenie. */
  refreshing: boolean
  /** Motyw faktycznie użyty (system rozwiązany do dark/light). */
  resolvedTheme: 'dark' | 'light'
}

export interface MailowoApi {
  getInfo(): Promise<AppInfo>
  markVersionSeen(version: string): Promise<void>
  openLogs(): Promise<void>
  checkForUpdates(): Promise<void>
  installUpdate(): Promise<void>
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void

  getState(): Promise<UiState>
  onState(cb: (state: UiState) => void): () => void
  onEditAccount(cb: (id: string) => void): () => void
  addAccount(input: AccountInput): Promise<void>
  updateAccount(id: string, patch: Partial<AccountInput>): Promise<void>
  removeAccount(id: string): Promise<void>
  reorderAccounts(ids: string[]): Promise<void>
  selectAccount(id: string | null): Promise<void>
  showAccountMenu(id: string): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<void>
  refreshAll(): Promise<void>
  testNotification(): Promise<NotifyTestResult>
  openNotificationSettings(): Promise<void>
  getMcpInfo(): Promise<McpInfo>
  installMcpDesktop(): Promise<{ ok: boolean; path?: string; error?: string }>
  copyText(text: string): Promise<void>
  testImap(config: ImapConfig, password: string, accountId: string | null): Promise<ImapTestResult>
  hasImapPassword(accountId: string): Promise<boolean>
  getWebLogin(accountId: string): Promise<WebLoginInfo | null>
  getSyncStatus(): Promise<SyncStatus>
  onSyncStatus(cb: (s: SyncStatus) => void): () => void
  syncConnect(token: string): Promise<SyncStatus>
  syncDisconnect(): Promise<SyncStatus>
  syncNow(): Promise<SyncStatus>
  /** Renderer otwiera okno dialogowe: widoki kont trzeba schować, bo przykryłyby dialog. */
  setOverlay(open: boolean): Promise<void>
  setBadge(total: number, overlayPng: string | null, trayPng: string): Promise<void>
}
