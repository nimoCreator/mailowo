import { app, BrowserWindow, Menu, dialog, Notification, WebContentsView, nativeImage, session, shell, type Session, type WebContents } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Account, AccountInput, AccountStatus, ImapConfig, NotifyTestResult, Settings, UiState, WebLoginInput } from '../shared/types'
import { provider } from '../shared/providers'
import { translate, type MessageKey } from '../shared/i18n'
import { load, save, saveNow, type Persisted } from './store'
import { log } from './log'
import { testImap } from './mail'
import { getPassword, setPassword, deletePassword, getWebLogin, setWebLogin, deleteWebLogin } from './secrets'

export const SIDEBAR_WIDTH = 76
const PEEK_TIMEOUT_MS = 45_000
/** Tyle licznik musi się nie zmieniać, żeby uznać ciche sprawdzenie za skończone. */
const PEEK_STABLE_MS = 3_000
const PEEK_LOGIN_MS = 12_000
const LOGIN_HOST = /^https:\/\/(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com)\//
const FEED_TIMEOUT_MS = 20_000

/** Zwykły Chrome bez znaczników Electron/Mailowo, żeby Google i Microsoft nie blokowały logowania. */
export function chromeUserAgent(): string {
  return app.userAgentFallback
    .replace(/\s?Electron\/[\d.]+/i, '')
    .replace(/\s?mailowo\/[\d.]+/i, '')
    .replace(/\s?Mailowo\/[\d.]+/i, '')
}

/**
 * Google blokuje logowanie w osadzonych przeglądarkach („This browser or app may not be secure”).
 * Domyślnie Mailowo na stronach logowania Google wygląda jak zwykły Chrome: czysty User-Agent
 * i Client Hints z marką „Google Chrome” (spójne w nagłówkach i w JS).
 * Tryb zgodności (per konto) przedstawia się jako Firefox, bez Client Hints.
 */
export const FIREFOX_UA =
  process.platform === 'darwin'
    ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0'
    : process.platform === 'linux'
      ? 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0'

const CHROME_MAJOR = process.versions.chrome.split('.')[0]

export function isGoogleLogin(url: string): boolean {
  try {
    return new URL(url).hostname === 'accounts.google.com'
  } catch {
    return false
  }
}

/** Dopisuje „Google Chrome” do listy marek w nagłówku sec-ch-ua(-full-version-list). */
function withChromeBrand(value: string, version: string): string {
  if (/"Google Chrome"/.test(value)) return value
  return `${value}, "Google Chrome";v="${version}"`
}

const preparedSessions = new WeakSet<Session>()

function prepareSession(ses: Session, compat: () => boolean): void {
  if (preparedSessions.has(ses)) return
  preparedSessions.add(ses)
  ses.setUserAgent(chromeUserAgent())
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://accounts.google.com/*'] }, (details, callback) => {
    const headers = { ...details.requestHeaders }
    const firefox = compat()
    for (const key of Object.keys(headers)) {
      const k = key.toLowerCase()
      if (k === 'user-agent') headers[key] = firefox ? FIREFOX_UA : chromeUserAgent()
      else if (firefox && k.startsWith('sec-ch-ua')) delete headers[key]
      else if (!firefox && k === 'sec-ch-ua') headers[key] = withChromeBrand(headers[key], CHROME_MAJOR)
      else if (!firefox && k === 'sec-ch-ua-full-version-list')
        headers[key] = withChromeBrand(headers[key], process.versions.chrome)
    }
    callback({ requestHeaders: headers })
  })
}

/** navigator.userAgent strony też musi pasować do nagłówka. */
export function followGoogleLogin(wc: WebContents, compat: () => boolean): void {
  const apply = (url: string): void => {
    const ua = isGoogleLogin(url) && compat() ? FIREFOX_UA : chromeUserAgent()
    if (wc.getUserAgent() !== ua) wc.setUserAgent(ua)
  }
  wc.on('did-start-navigation', (details) => {
    if (details.isMainFrame) apply(details.url)
  })
  wc.on('did-create-window', (child) => followGoogleLogin(child.webContents, compat))
}

function partitionFor(id: string): string {
  return `persist:account-${id}`
}

interface Live {
  view: WebContentsView
  lastActive: number
}

export class AccountManager {
  data: Persisted
  private live = new Map<string, Live>()
  private unread = new Map<string, number | null>()
  private status = new Map<string, AccountStatus>()
  /** Skąd pochodzi ostatni licznik; liczb z różnych źródeł nie wolno porównywać. */
  private countSource = new Map<string, CountSource>()
  /** Ostatni odczyt z otwartej strony (null = strona nie pokazuje teraz Odebranych). */
  private pageCount = new Map<string, number | null>()
  /** Wiadomości Gmaila, o których już wiadomo (powiadomienia tylko o nowszych). */
  private feedSeen = new Map<string, { ids: Set<string>; newest: number }>()
  private failed = new Set<string>()
  private refreshing = false
  private overlay = false
  private peeking = false
  private onChange: () => void = () => undefined
  /** Zmiana danych do synchronizacji (konta, kolejność). */
  onDataChanged: () => void = () => undefined

  constructor(private getWindow: () => BrowserWindow | null) {
    this.data = load()
    if (this.data.activeId && !this.data.accounts.some((a) => a.id === this.data.activeId)) this.data.activeId = null
    if (!this.data.activeId && this.data.accounts.length) this.data.activeId = this.data.accounts[0].id
    for (const a of this.data.accounts) {
      this.status.set(a.id, 'asleep')
      this.unread.set(a.id, null)
    }
  }

  setChangeListener(fn: () => void): void {
    this.onChange = fn
  }

  t(key: MessageKey, params?: Record<string, string | number>): string {
    return translate(this.data.settings.language, key, params)
  }

  get settings(): Settings {
    return this.data.settings
  }

  state(resolvedTheme: 'dark' | 'light'): UiState {
    return {
      accounts: this.data.accounts,
      settings: this.data.settings,
      activeId: this.data.activeId,
      unread: Object.fromEntries(this.data.accounts.map((a) => [a.id, this.unread.get(a.id) ?? null])),
      status: Object.fromEntries(this.data.accounts.map((a) => [a.id, this.status.get(a.id) ?? 'asleep'])),
      failed: this.data.accounts.filter((a) => this.failed.has(a.id)).map((a) => a.id),
      refreshing: this.refreshing,
      resolvedTheme,
    }
  }

  unreadOf(id: string): number | null {
    return this.unread.get(id) ?? null
  }

  total(): number {
    let sum = 0
    for (const a of this.data.accounts) sum += this.unread.get(a.id) ?? 0
    return sum
  }

  persist(now = false): void {
    if (now) saveNow(this.data)
    else save(this.data)
  }

  private changed(): void {
    this.persist()
    this.onDataChanged()
    this.onChange()
  }

  // ---------- konta ----------

  add(input: AccountInput): void {
    const p = provider(input.provider)
    const account: Account = {
      id: randomUUID(),
      provider: input.provider,
      name: input.name.trim() || this.t(`provider.${input.provider}`),
      url: normalizeUrl(input.url || p.url),
      color: input.color || p.color,
      icon: input.icon ?? null,
      avatar: null,
      notify: input.notify ?? true,
      imap: cleanImap(input.imap),
    }
    if (account.imap && input.imapPassword) storePassword(account.id, input.imapPassword)
    if (input.webLogin) applyWebLogin(account.id, input.webLogin)
    this.data.accounts.push(account)
    this.status.set(account.id, 'asleep')
    this.unread.set(account.id, null)
    this.select(account.id)
    this.changed()
  }

  update(id: string, patch: Partial<AccountInput>): void {
    const a = this.find(id)
    if (!a) return
    const urlChanged = patch.url !== undefined && normalizeUrl(patch.url) !== a.url
    const { imapPassword, imap, webLogin, ...rest } = patch
    Object.assign(a, {
      ...rest,
      name: patch.name !== undefined ? patch.name.trim() || a.name : a.name,
      url: patch.url !== undefined ? normalizeUrl(patch.url) : a.url,
    })
    if (imap !== undefined) {
      a.imap = cleanImap(imap)
      if (!a.imap) deletePassword(id)
    }
    if (a.imap && imapPassword) storePassword(id, imapPassword)
    if (webLogin === null) deleteWebLogin(id)
    else if (webLogin) applyWebLogin(id, webLogin)
    if (urlChanged && this.live.has(id)) this.live.get(id)!.view.webContents.loadURL(a.url)
    this.changed()
  }

  async remove(id: string): Promise<void> {
    this.destroyView(id)
    deletePassword(id)
    deleteWebLogin(id)
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id)
    this.unread.delete(id)
    this.status.delete(id)
    this.countSource.delete(id)
    this.feedSeen.delete(id)
    this.failed.delete(id)
    if (this.data.activeId === id) this.data.activeId = this.data.accounts[0]?.id ?? null
    if (this.data.activeId) this.select(this.data.activeId)
    this.changed()
    // Usuń cookies i dane logowania tego konta.
    try {
      await session.fromPartition(partitionFor(id)).clearStorageData()
    } catch (err) {
      log.warn('clearStorageData failed', err)
    }
  }

  reorder(ids: string[]): void {
    const byId = new Map(this.data.accounts.map((a) => [a.id, a]))
    const next = ids.map((id) => byId.get(id)).filter((a): a is Account => !!a)
    for (const a of this.data.accounts) if (!next.includes(a)) next.push(a)
    this.data.accounts = next
    this.changed()
  }

  /** Skróty: Ctrl+1…9 konto, Ctrl+Tab / Ctrl+Shift+Tab następne/poprzednie, Ctrl+R przeładuj, Ctrl+Shift+R sprawdź wszystkie, Ctrl+0 ostatnie. */
  handleShortcut(input: Electron.Input): boolean {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return false
    const list = this.data.accounts
    if (!list.length) return false
    const cur = list.findIndex((a) => a.id === this.data.activeId)
    if (/^[1-9]$/.test(input.key) && !input.shift) {
      const target = list[Number(input.key) - 1]
      if (target) this.select(target.id)
      return true
    }
    if (input.key === '0' && !input.shift) {
      this.select(list[list.length - 1].id)
      return true
    }
    if (input.key === 'Tab') {
      const next = (cur + (input.shift ? -1 : 1) + list.length) % list.length
      this.select(list[next].id)
      return true
    }
    if (input.key.toLowerCase() === 'r' && input.shift) {
      void this.refreshAll()
      return true
    }
    if ((input.key === 'r' || input.key === 'R') && !input.shift && this.data.activeId) {
      this.reload(this.data.activeId)
      return true
    }
    return false
  }

  /** Przyjmuje konta z synchronizacji (inne urządzenie). Logowania zostają lokalne. */
  applySynced(remote: Account[]): void {
    const keep = new Set(remote.map((a) => a.id))
    for (const a of [...this.data.accounts]) {
      if (!keep.has(a.id)) void this.remove(a.id)
    }
    const byId = new Map(this.data.accounts.map((a) => [a.id, a]))
    const next: Account[] = []
    for (const r of remote) {
      const local = byId.get(r.id)
      if (local) {
        Object.assign(local, { ...r, avatar: local.avatar ?? r.avatar ?? null })
        next.push(local)
      } else {
        const fresh: Account = { ...r, avatar: r.avatar ?? null }
        this.status.set(fresh.id, 'asleep')
        this.unread.set(fresh.id, null)
        next.push(fresh)
      }
    }
    this.data.accounts = next
    if (!this.data.activeId || !keep.has(this.data.activeId)) this.data.activeId = next[0]?.id ?? null
    if (this.data.activeId) this.select(this.data.activeId)
    this.persist()
    this.onChange()
  }

  find(id: string): Account | undefined {
    return this.data.accounts.find((a) => a.id === id)
  }

  select(id: string | null): void {
    this.data.activeId = id && this.find(id) ? id : null
    if (this.data.activeId) {
      const live = this.ensureView(this.data.activeId)
      live.lastActive = Date.now()
    }
    this.layout()
    this.changed()
  }

  reload(id: string): void {
    const live = this.live.get(id)
    const a = this.find(id)
    if (live && a) live.view.webContents.loadURL(a.url)
  }

  sleep(id: string): void {
    if (id === this.data.activeId) return
    this.destroyView(id)
    this.onChange()
  }

  private settingsListener: (patch: Partial<Settings>) => void = () => undefined
  setSettingsListener(fn: (patch: Partial<Settings>) => void): void {
    this.settingsListener = fn
  }
  updateSettingsFromTray(patch: Partial<Settings>): void {
    this.settingsListener(patch)
  }

  setOverlay(open: boolean): void {
    this.overlay = open
    this.layout()
  }

  // ---------- widoki ----------

  private ensureView(id: string): Live {
    let live = this.live.get(id)
    if (live) return live
    const a = this.find(id)!
    const view = this.createView(a)
    live = { view, lastActive: Date.now() }
    this.live.set(id, live)
    this.getWindow()?.contentView.addChildView(view)
    this.status.set(id, 'loading')
    view.webContents.loadURL(a.url).catch((err) => log.warn('loadURL', a.name, err))
    return live
  }

  private createView(a: Account): WebContentsView {
    const ses = this.sessionFor(a.id)
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: join(__dirname, '../preload/account.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: true,
        additionalArguments: [`--mailowo-provider=${a.provider}`, `--mailowo-compat=${a.googleCompat ? 1 : 0}`],
      },
    })
    view.setBackgroundColor('#ffffff')
    view.setVisible(false)
    const wc = view.webContents
    followGoogleLogin(wc, () => this.compat(a.id))
    wc.setWindowOpenHandler(({ url }) => this.handleOpen(a, url, wc))
    wc.on('before-input-event', (e, input) => {
      if (this.handleShortcut(input)) e.preventDefault()
    })
    // Nawigacja w samej zakładce (przekierowania logowania, SSO uczelni/firmy) zawsze zostaje w Mailowo.
    // Na zewnątrz otwierają się tylko linki otwierane w nowym oknie (np. linki z treści maili).
    wc.on('will-navigate', (e, url) => {
      if (!/^https?:/i.test(url)) {
        e.preventDefault()
        if (/^mailto:/i.test(url)) void shell.openExternal(url)
      }
    })
    wc.on('did-finish-load', () => {
      if (this.live.get(a.id)?.view === view && this.status.get(a.id) === 'loading') {
        this.status.set(a.id, 'awake')
        this.onChange()
      }
    })
    wc.on('render-process-gone', (_e, details) => log.warn('account view gone', a.name, details.reason))
    return view
  }

  private sessionFor(id: string): Session {
    const ses = session.fromPartition(partitionFor(id))
    prepareSession(ses, () => this.compat(id))
    if (this.find(id)?.provider === 'custom') keepSessionCookies(ses)
    return ses
  }

  // ---------- zapamiętane logowanie do strony poczty ----------

  private lastAutoSubmit = new Map<string, number>()
  private dontAsk = new Set<string>()

  /** Konto, do którego należy strona (tylko własne poczty, tylko jej własna domena). */
  private webLoginAccount(sender: WebContents, frame: Electron.WebFrameMain | null): Account | null {
    const id = this.idForContents(sender)
    const a = id ? this.find(id) : undefined
    if (!a || a.provider !== 'custom' || !frame || frame !== sender.mainFrame) return null
    try {
      const u = new URL(frame.url)
      const own = siteOf(new URL(a.url).hostname)
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
      if (u.hostname !== own && !u.hostname.endsWith('.' + own)) return null
    } catch {
      return null
    }
    return a
  }

  /** Strona pokazała formularz logowania: dane do wpisania (i czy od razu wysłać). */
  webLoginFor(sender: WebContents, frame: Electron.WebFrameMain | null): { user: string; password: string; submit: boolean } | null {
    const a = this.webLoginAccount(sender, frame)
    if (!a) return null
    const login = getWebLogin(a.id)
    if (!login) return null
    // Wysyłaj automatycznie najwyżej raz na 2 minuty, żeby złe hasło nie kręciło się w kółko.
    const now = Date.now()
    const last = this.lastAutoSubmit.get(a.id) ?? 0
    const submit = login.auto && now - last > 120_000
    if (submit) this.lastAutoSubmit.set(a.id, now)
    log.info('web login fill', a.name, submit ? 'submit' : 'fill only')
    return { user: login.user, password: login.password, submit }
  }

  /** Użytkownik zalogował się ręcznie: zaproponuj zapamiętanie hasła. */
  async webLoginCaptured(sender: WebContents, frame: Electron.WebFrameMain | null, user: string, password: string): Promise<void> {
    const a = this.webLoginAccount(sender, frame)
    const win = this.getWindow()
    if (!a || !win || !password || this.dontAsk.has(a.id)) return
    const saved = getWebLogin(a.id)
    if (saved && saved.user === user && saved.password === password) return
    this.dontAsk.add(a.id) // jedno pytanie naraz
    log.info('web login ask', a.name, saved ? 'update' : 'new')
    const r = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: [this.t('weblogin.save'), this.t('weblogin.notNow')],
      defaultId: 0,
      cancelId: 1,
      title: this.t('weblogin.askTitle'),
      message: this.t(saved ? 'weblogin.askUpdate' : 'weblogin.ask', { name: a.name }),
      detail: this.t('weblogin.askDetail'),
    })
    if (r.response === 0) {
      this.dontAsk.delete(a.id)
      applyWebLogin(a.id, { user, password, auto: saved?.auto ?? true })
      this.lastAutoSubmit.set(a.id, Date.now())
      log.info('web login saved', a.name)
    }
    // „Nie teraz”: nie pytaj ponownie do ponownego uruchomienia.
  }

  private isInApp(a: Account, url: string): boolean {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
      const own = siteOf(new URL(a.url).hostname)
      const hosts = [own, ...provider(a.provider).inAppHosts]
      return hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))
    } catch {
      return false
    }
  }

  private compat(id: string): boolean {
    return !!this.find(id)?.googleCompat
  }

  private handleOpen(a: Account, url: string, opener: WebContents): Electron.WindowOpenHandlerResponse {
    // Logowanie zawsze w samej zakładce: tam działają ustawienia sesji i wygląd przeglądarki.
    if (/^https:\/\/accounts\.google\.com\//.test(url)) {
      void opener.loadURL(url)
      return { action: 'deny' }
    }
    if (url === 'about:blank' || this.isInApp(a, url)) {
      // Okna logowania i podglądu wiadomości w tej samej sesji konta.
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000,
          height: 760,
          autoHideMenuBar: true,
          webPreferences: {
            session: this.sessionFor(a.id),
            preload: join(__dirname, '../preload/account.js'),
            additionalArguments: [`--mailowo-provider=${a.provider}`, `--mailowo-compat=${a.googleCompat ? 1 : 0}`],
            contextIsolation: true,
            sandbox: true,
          },
        },
      }
    }
    void shell.openExternal(url)
    return { action: 'deny' }
  }

  private destroyView(id: string): void {
    const live = this.live.get(id)
    if (!live) return
    this.live.delete(id)
    this.pageCount.delete(id)
    clearTimeout(this.feedTimers.get(id))
    this.feedTimers.delete(id)
    try {
      this.getWindow()?.contentView.removeChildView(live.view)
    } catch {
      // okno mogło już zniknąć
    }
    live.view.webContents.close()
    this.status.set(id, 'asleep')
  }

  layout(): void {
    const win = this.getWindow()
    if (!win) return
    const [w, h] = win.getContentSize()
    for (const [id, live] of this.live) {
      const visible = id === this.data.activeId && !this.overlay
      live.view.setBounds({ x: SIDEBAR_WIDTH, y: 0, width: Math.max(0, w - SIDEBAR_WIDTH), height: h })
      live.view.setVisible(visible)
      if (visible) live.lastActive = Date.now()
    }
  }

  // ---------- liczniki ----------

  /** Zdarzenie z preloadu strony poczty. null = strona nie pokazuje teraz licznika Odebranych. */
  handleUnread(sender: WebContents, count: number | null): void {
    const peek = this.peeks.get(sender.id)
    if (peek) return peek.report(count)
    const id = this.idForContents(sender)
    const a = id ? this.find(id) : undefined
    if (!a) return
    this.pageCount.set(a.id, count)
    // Gmail: źródłem jest kanał Atom (działa niezależnie od otwartego folderu), strona tylko podpowiada, że coś się zmieniło.
    if (a.provider === 'gmail') this.scheduleFeed(a)
    else if (count !== null) this.setUnread(a.id, count, 'inbox')
  }

  handleAvatar(sender: WebContents, url: string): void {
    const id = this.idForContents(sender)
    const a = id ? this.find(id) : undefined
    if (a && a.avatar !== url) {
      a.avatar = url
      this.changed()
    }
  }

  private idForContents(wc: WebContents): string | null {
    for (const [id, live] of this.live) if (live.view.webContents.id === wc.id) return id
    return this.peeks.get(wc.id)?.id ?? null
  }

  private setUnread(id: string, count: number, source: CountSource): void {
    const a = this.find(id)
    if (!a) return
    const prev = this.unread.get(id)
    const comparable = this.countSource.get(id) === source
    this.countSource.set(id, source)
    const recovered = this.failed.delete(id)
    if (prev === count) {
      if (recovered) this.onChange()
      return
    }
    this.unread.set(id, count)
    // Bez listy wiadomości powiadamiaj o wzroście licznika po pierwszym znanym odczycie.
    if (source === 'inbox' && comparable && prev != null && count > prev) {
      this.notify(a, count - prev, () => this.plainNotification(a, count - prev, count))
    }
    this.onChange()
  }

  /** Kanał Gmaila: licznik i powiadomienia o konkretnych nowych wiadomościach (także gdy licznik nie wzrósł). */
  private applyFeed(a: Account, feed: { count: number; entries: FeedEntry[] }): void {
    const seen = this.feedSeen.get(a.id)
    const time = (e: FeedEntry): number => Date.parse(e.issued) || 0
    // Zapas 10 minut na wiadomości dostarczone z opóźnieniem; starsze to np. ręcznie oznaczone jako nieprzeczytane.
    const fresh = seen ? feed.entries.filter((e) => !seen.ids.has(e.id) && time(e) >= seen.newest - 600_000) : []
    const next = seen ?? { ids: new Set<string>(), newest: 0 }
    for (const e of feed.entries) {
      next.ids.add(e.id)
      next.newest = Math.max(next.newest, time(e))
    }
    this.feedSeen.set(a.id, next)
    this.setUnread(a.id, feed.count, 'feed')
    if (fresh.length) this.notify(a, fresh.length, () => this.feedNotification(a, fresh))
  }

  private notify(a: Account, added: number, content: () => { title: string; body: string }): void {
    if (!this.data.settings.notifications || !a.notify || !Notification.isSupported()) {
      log.info('notify skipped', a.name, this.data.settings.notifications, a.notify, Notification.isSupported())
      return
    }
    log.info('notify', a.name, added)
    this.showNotification(content(), a)
  }

  private plainNotification(a: Account, added: number, total: number): { title: string; body: string } {
    const head = added === 1 ? this.t('notify.one') : this.t('notify.many', { n: added })
    return { title: a.name, body: `${head} (${this.t('notify.total', { n: total })})` }
  }

  private feedNotification(a: Account, fresh: FeedEntry[]): { title: string; body: string } {
    if (fresh.length === 1) {
      const e = fresh[0]
      return { title: `${e.author} · ${a.name}`, body: e.title + (e.summary ? `\n${e.summary}` : '') }
    }
    const lines = fresh.slice(0, 3).map((e) => `${e.author}: ${e.title}`)
    if (fresh.length > 3) lines.push(this.t('notify.more', { n: fresh.length - 3 }))
    return { title: `${this.t('notify.many', { n: fresh.length })} · ${a.name}`, body: lines.join('\n') }
  }

  /** Bez referencji obiekt znika z pamięci i kliknięcie w powiadomienie przestaje działać. */
  private shown = new Set<Notification>()

  private showNotification(
    content: { title: string; body: string },
    a?: Account,
    onResult: (r: NotifyTestResult) => void = () => undefined,
  ): void {
    const n = new Notification({
      title: content.title,
      body: content.body,
      silent: false,
      ...(a?.icon ? { icon: nativeImage.createFromDataURL(a.icon) } : {}),
    })
    this.shown.add(n)
    if (this.shown.size > 50) this.shown.delete(this.shown.values().next().value!)
    n.on('show', () => {
      log.info('notification shown')
      onResult({ ok: true })
    })
    n.on('failed', (_e, err) => {
      log.warn('notification failed', err)
      onResult({ ok: false, error: String(err) })
    })
    n.on('click', () => {
      const win = this.getWindow()
      if (win) {
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
      }
      if (a) this.select(a.id)
    })
    n.show()
  }

  /** Czy system przyjął testowe powiadomienie. */
  testNotification(): Promise<NotifyTestResult> {
    if (!Notification.isSupported()) return Promise.resolve({ ok: false, error: 'not supported' })
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 5_000)
      this.showNotification({ title: this.t('notify.testTitle'), body: this.t('notify.testBody') }, undefined, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
    })
  }

  // ---------- usypianie i ciche sprawdzanie ----------

  private peeks = new Map<number, { id: string; report: (count: number | null) => void }>()

  /** Co minutę: usypia zakładki nieużywane dłużej niż ustawiony czas. */
  sweep(): void {
    const after = this.data.settings.sleepAfterMin
    if (!after) return
    const now = Date.now()
    for (const [id, live] of [...this.live]) {
      if (id === this.data.activeId) continue
      if (now - live.lastActive > after * 60_000) {
        log.info('sleep', this.find(id)?.name)
        this.destroyView(id)
        this.onChange()
      }
    }
  }

  /** Co ustawiony czas: uśpione konta i otwarte strony, na których nie widać teraz Odebranych. */
  async checkSleeping(): Promise<void> {
    if (this.checking) return
    await this.checkAccounts(false)
  }

  /** Co minutę: otwarte zakładki Gmaila (kanał Atom jest lekki). */
  pollLive(): void {
    for (const a of this.data.accounts) if (a.provider === 'gmail' && this.live.has(a.id)) this.scheduleFeed(a, 0)
  }

  /** Przycisk „Sprawdź wszystkie skrzynki”: sprawdza każde konto teraz i pokazuje podsumowanie. */
  async refreshAll(): Promise<void> {
    if (this.refreshing || !this.data.accounts.length) return
    this.refreshing = true
    this.onChange()
    try {
      while (this.checking) await this.checking
      await this.checkAccounts(true)
      this.showSummary()
    } finally {
      this.refreshing = false
      this.onChange()
    }
  }

  private showSummary(): void {
    const total = this.total()
    const failed = this.data.accounts.filter((a) => this.failed.has(a.id)).map((a) => a.name)
    log.info('refresh all', total, 'failed', failed.length)
    if (!this.data.settings.notifications || !Notification.isSupported()) return
    const lines: string[] = []
    const withUnread = this.data.accounts.filter((a) => this.unread.get(a.id))
    if (withUnread.length) lines.push(withUnread.map((a) => `${a.name}: ${this.unread.get(a.id)}`).join(' · '))
    if (failed.length) lines.push(this.t('notify.summaryFailed', { names: failed.join(', ') }))
    this.showNotification({
      title: total ? this.t('sidebar.unread', { n: total }) : this.t('notify.summaryNone'),
      body: lines.join('\n'),
    })
  }

  private checking: Promise<void> | null = null

  private checkAccounts(force: boolean): Promise<void> {
    const run = async (): Promise<void> => {
      const check = async (a: Account): Promise<void> => {
        let ok = false
        try {
          ok = await this.checkAccount(a, force)
        } catch (err) {
          log.warn('check failed', a.name, err)
        }
        if (!this.find(a.id)) return
        if (ok) this.failed.delete(a.id)
        else {
          log.warn('no unread count', a.name)
          this.failed.add(a.id)
        }
        this.onChange()
      }
      // Najwyżej trzy naraz: sprawdzenie przez stronę wczytuje całą pocztę.
      const queue = [...this.data.accounts]
      const worker = async (): Promise<void> => {
        for (let a = queue.shift(); a; a = queue.shift()) if (this.find(a.id)) await check(a)
      }
      await Promise.all([worker(), worker(), worker()])
    }
    const p = run().finally(() => {
      this.checking = null
    })
    this.checking = p
    return p
  }

  /** Zwraca false, gdy nie udało się poznać licznika (np. konto jest wylogowane). */
  private async checkAccount(a: Account, force: boolean): Promise<boolean> {
    if (a.provider === 'gmail' && (await this.checkGmailFeed(a))) return true
    const fromPage = (): number | null => (this.live.has(a.id) ? (this.pageCount.get(a.id) ?? null) : null)
    if (!force || a.provider === 'gmail') {
      const page = fromPage()
      if (page !== null) {
        this.setUnread(a.id, page, 'inbox')
        return true
      }
    }
    const password = a.imap ? getPassword(a.id) : null
    if (a.imap && password) {
      const r = await testImap(a.imap, password)
      if (r.ok) {
        this.setUnread(a.id, r.unseen, 'inbox')
        return true
      }
      log.warn('imap check failed', a.name, r.error)
    }
    const count = (await this.peek(a)) ?? fromPage()
    if (count === null) return false
    this.setUnread(a.id, count, 'inbox')
    return true
  }

  private feedTimers = new Map<string, NodeJS.Timeout>()

  /** Strona zgłosiła zmianę: zapytaj kanał, a gdy nie działa, użyj liczby ze strony. */
  private scheduleFeed(a: Account, delay = 1_500): void {
    clearTimeout(this.feedTimers.get(a.id))
    this.feedTimers.set(
      a.id,
      setTimeout(async () => {
        this.feedTimers.delete(a.id)
        if (await this.checkGmailFeed(a)) return
        const page = this.pageCount.get(a.id)
        if (page != null) this.setUnread(a.id, page, 'inbox')
      }, delay),
    )
  }

  private async checkGmailFeed(a: Account): Promise<boolean> {
    try {
      let feed = await this.fetchGmailFeed(a)
      // Gmail z kartami liczy na stronie tylko kartę „Główne”, a pełny kanał wszystkie. Trzymaj się tego, co widać na stronie.
      const page = this.pageCount.get(a.id)
      if (page && feed.count !== null && feed.count !== page) {
        const primary = !a.gmailPrimary
        const other = await this.fetchGmailFeed(a, primary).catch(() => null)
        if (other?.count === page && this.find(a.id)) {
          log.info('gmail feed switched', a.name, primary ? 'primary' : 'all')
          a.gmailPrimary = primary
          this.persist()
          // Pełny kanał pokaże też stare wiadomości z innych kart: to nie są nowe.
          if (!primary) this.feedSeen.delete(a.id)
          feed = other
        }
      }
      if (feed.count === null) return false
      this.applyFeed(a, { count: feed.count, entries: feed.entries })
      return true
    } catch (err) {
      log.warn('gmail feed failed', a.name, String(err))
      return false
    }
  }

  /** Kanał Atom Gmaila: liczba nieprzeczytanych i najnowsze wiadomości (wymaga zalogowanej sesji). */
  async fetchGmailFeed(a: Account, primary = !!a.gmailPrimary): Promise<{ count: number | null; entries: FeedEntry[] }> {
    const base = a.url.match(/^https:\/\/mail\.google\.com\/mail\/u\/\d+\//)?.[0] ?? 'https://mail.google.com/mail/u/0/'
    const res = await this.sessionFor(a.id).fetch(base + 'feed/atom' + (primary ? '/%5Esmartlabel_personal' : ''), {
      cache: 'no-store',
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`feed ${res.status}`)
    const text = await res.text()
    const parsed = parseGmailFeed(text, this.t('notify.noSubject'))
    if (parsed.count == null) log.warn('gmail feed without count', a.name, res.headers.get('content-type'), res.url.slice(0, 60))
    return parsed
  }

  /** Ładuje stronę w niewidocznym widoku, czeka na ustalony licznik i ją zamyka. */
  private peek(a: Account): Promise<number | null> {
    return new Promise((resolve) => {
      const view = this.createView(a)
      const wc = view.webContents
      const wcId = wc.id
      let last: number | null = null
      let stable: NodeJS.Timeout | undefined
      let done = false
      const finish = (): void => {
        if (done) return
        done = true
        clearTimeout(timer)
        clearTimeout(stable)
        this.peeks.delete(wcId)
        if (!wc.isDestroyed()) wc.close()
        resolve(last)
      }
      const report = (count: number | null): void => {
        last = count
        clearTimeout(stable)
        if (count !== null) stable = setTimeout(finish, PEEK_STABLE_MS)
        // Zostaje na stronie logowania (a nie tylko przez nią przechodzi): konto jest wylogowane.
        else if (!wc.isDestroyed() && LOGIN_HOST.test(wc.getURL())) stable = setTimeout(finish, PEEK_LOGIN_MS)
      }
      this.peeks.set(wcId, { id: a.id, report })
      const timer = setTimeout(finish, PEEK_TIMEOUT_MS)
      // Przekierowanie logowania przerywa pierwsze wczytanie (ERR_ABORTED), ale strona dalej się ładuje.
      wc.loadURL(a.url).catch((err: { code?: string }) => {
        if (err?.code !== 'ERR_ABORTED') finish()
      })
    })
  }

  // ---------- menu kontekstowe ----------

  showMenu(id: string, onEdit: (id: string) => void): void {
    const a = this.find(id)
    const win = this.getWindow()
    if (!a || !win) return
    Menu.buildFromTemplate([
      { label: this.t('menu.edit'), click: () => onEdit(id) },
      { label: this.t('menu.reload'), enabled: this.live.has(id), click: () => this.reload(id) },
      { label: this.t('menu.sleep'), enabled: this.live.has(id) && id !== this.data.activeId, click: () => this.sleep(id) },
      { type: 'separator' },
      {
        label: a.notify ? this.t('menu.mute') : this.t('menu.unmute'),
        click: () => this.update(id, { notify: !a.notify }),
      },
      ...(a.provider === 'gmail'
        ? [
            {
              label: this.t('menu.googleCompat'),
              type: 'checkbox' as const,
              checked: !!a.googleCompat,
              click: () => {
                a.googleCompat = !a.googleCompat
                this.changed()
                // Widok z nowymi ustawieniami.
                const wasActive = this.data.activeId === id
                this.destroyView(id)
                if (wasActive) this.select(id)
              },
            },
          ]
        : []),
      { type: 'separator' },
      {
        label: this.t('menu.remove'),
        click: async () => {
          const r = await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: [this.t('remove.confirm'), this.t('common.cancel')],
            defaultId: 1,
            cancelId: 1,
            title: this.t('remove.title'),
            message: this.t('remove.message', { name: a.name }),
            detail: this.t('remove.detail'),
          })
          if (r.response === 0) await this.remove(id)
        },
      },
    ]).popup({ window: win })
  }
}

/** Domena „rejestrowa” w uproszczeniu (poczta.firma.pl -> firma.pl, x.co.uk -> x.co.uk). */
function siteOf(host: string): string {
  const parts = host.split('.')
  if (parts.length <= 2 || /^\d+$/.test(parts[parts.length - 1])) return host
  const two = parts.slice(-2).join('.')
  if (/^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(two) || /^(com|org|net|edu|gov)\.pl$/.test(two)) return parts.slice(-3).join('.')
  return two
}

function normalizeUrl(url: string): string {
  const t = url.trim()
  if (!t) return t
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

type CountSource = 'feed' | 'inbox'

export interface FeedEntry {
  id: string
  title: string
  summary: string
  author: string
  email: string
  issued: string
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim()
}

function inner(xml: string, name: string): string {
  const open = xml.indexOf(`<${name}>`)
  if (open < 0) return ''
  const close = xml.indexOf(`</${name}>`, open)
  return close < 0 ? '' : xml.slice(open + name.length + 2, close)
}

export function parseGmailFeed(xml: string, noSubject: string): { count: number | null; entries: FeedEntry[] } {
  const count = inner(xml, 'fullcount')
  const entries: FeedEntry[] = []
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = m[1]
    const author = inner(body, 'author')
    const name = decodeXml(inner(author, 'name'))
    const email = decodeXml(inner(author, 'email'))
    entries.push({
      id: decodeXml(inner(body, 'id')) || `${email}|${decodeXml(inner(body, 'issued'))}`,
      title: decodeXml(inner(body, 'title')) || noSubject,
      summary: decodeXml(inner(body, 'summary')),
      author: name || email,
      email,
      issued: decodeXml(inner(body, 'issued')),
    })
  }
  return { count: count ? Number(count) : null, entries }
}

function cleanImap(c: ImapConfig | null | undefined): ImapConfig | null {
  if (!c || !c.host?.trim() || !c.user?.trim()) return null
  const port = Math.floor(Number(c.port)) || 993
  return { host: c.host.trim(), port: Math.max(1, Math.min(65535, port)), secure: c.secure !== false, user: c.user.trim() }
}

function applyWebLogin(id: string, input: WebLoginInput): void {
  const user = String(input.user ?? '').trim()
  const password = input.password || getWebLogin(id)?.password || ''
  if (!password) return
  try {
    setWebLogin(id, { user, password, auto: input.auto !== false })
  } catch (err) {
    log.error('cannot store web login', err)
  }
}

const persistedSessions = new WeakSet<Session>()

/**
 * Wiele poczt (np. Roundcube) loguje ciasteczkiem „sesyjnym”, które przeglądarka kasuje przy zamknięciu.
 * W Mailowo zamknięcie aplikacji nie powinno wylogowywać, więc takie ciasteczka dostają termin ważności.
 */
function keepSessionCookies(ses: Session): void {
  if (persistedSessions.has(ses)) return
  persistedSessions.add(ses)
  ses.cookies.on('changed', (_e, cookie, _cause, removed) => {
    if (removed || !cookie.session || !cookie.domain) return
    const host = cookie.domain.replace(/^\./, '')
    const url = `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`
    ses.cookies
      .set({
        url,
        name: cookie.name,
        value: cookie.value,
        ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        sameSite: cookie.sameSite,
        expirationDate: Math.floor(Date.now() / 1000) + 14 * 24 * 3600,
      })
      .catch((err) => log.warn('keep cookie failed', cookie.name, String(err)))
  })
}

function storePassword(id: string, password: string): void {
  try {
    setPassword(id, password)
  } catch (err) {
    log.error('cannot store IMAP password', err)
  }
}
