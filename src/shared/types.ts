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
}

export type AccountInput = Pick<Account, 'provider' | 'name' | 'url' | 'color' | 'icon' | 'notify'>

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
}

export type AccountStatus = 'awake' | 'asleep' | 'loading'

export interface UiState {
  accounts: Account[]
  settings: Settings
  activeId: string | null
  unread: Record<string, number | null>
  status: Record<string, AccountStatus>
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
  testNotification(): Promise<void>
  /** Renderer otwiera okno dialogowe: widoki kont trzeba schować, bo przykryłyby dialog. */
  setOverlay(open: boolean): Promise<void>
  setBadge(total: number, overlayPng: string | null, trayPng: string): Promise<void>
}
