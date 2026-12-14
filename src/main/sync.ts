import { app, net } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { hostname } from 'node:os'
import type { Account, Settings, SyncStatus } from '../shared/types'
import type { AccountManager } from './accounts'
import { deletePassword, getPassword, setPassword } from './secrets'
import { log } from './log'

/**
 * Synchronizacja ustawień przez prywatny (secret) Gist na koncie GitHub użytkownika.
 * W Giście są: lista kont (nazwy, adresy, kolory, ikonki, ustawienia IMAP bez haseł) i wspólne ustawienia.
 * Nigdy: hasła, tokeny, ciasteczka ani logowania. Konflikt: wygrywa nowsza zmiana.
 */

const FILE_NAME = 'mailowo-settings.json'
const TOKEN_KEY = '__github_token'
const SYNC_EVERY_MS = 15 * 60_000
const UPLOAD_DELAY_MS = 8_000
/** Ustawienia wspólne dla urządzeń (autostart, MCP itp. zostają lokalne). */
const SHARED_SETTINGS = ['theme', 'language', 'notifications', 'sleepAfterMin', 'checkEveryMin'] as const

interface SyncState {
  gistId: string | null
  user: string | null
  localUpdatedAt: number
  lastSyncedAt: number
  remoteSeenAt: number
}

interface Payload {
  app: 'mailowo'
  version: 1
  updatedAt: number
  device: string
  accounts: Account[]
  settings: Partial<Settings>
}

const API = process.env.MAILOWO_GITHUB_API || 'https://api.github.com'
const stateFile = (): string => join(app.getPath('userData'), 'sync.json')

export class GistSync {
  private st: SyncState = { gistId: null, user: null, localUpdatedAt: 0, lastSyncedAt: 0, remoteSeenAt: 0 }
  private applying = false
  private busy = false
  private uploadTimer: NodeJS.Timeout | null = null
  private interval: NodeJS.Timeout | null = null
  private lastError: string | null = null

  constructor(
    private accounts: AccountManager,
    private applySettings: (patch: Partial<Settings>) => void,
    private onStatus: () => void,
  ) {
    try {
      this.st = { ...this.st, ...JSON.parse(readFileSync(stateFile(), 'utf8')) }
    } catch {
      /* pierwszy raz */
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(stateFile()), { recursive: true })
      writeFileSync(stateFile(), JSON.stringify(this.st), 'utf8')
    } catch (err) {
      log.warn('sync state save failed', err)
    }
  }

  private token(): string | null {
    return getPassword(TOKEN_KEY)
  }

  get connected(): boolean {
    return !!this.st.user && !!this.token()
  }

  status(): SyncStatus {
    return {
      connected: this.connected,
      user: this.st.user,
      lastSyncedAt: this.st.lastSyncedAt || null,
      busy: this.busy,
      error: this.lastError,
    }
  }

  start(): void {
    if (!this.connected) return
    if (this.interval) clearInterval(this.interval)
    this.interval = setInterval(() => void this.syncNow(), SYNC_EVERY_MS)
    setTimeout(() => void this.syncNow(), 4_000)
  }

  /** Lokalna zmiana kont lub wspólnych ustawień. */
  markChanged(): void {
    if (this.applying) return
    this.st.localUpdatedAt = Date.now()
    this.save()
    if (!this.connected) return
    if (this.uploadTimer) clearTimeout(this.uploadTimer)
    this.uploadTimer = setTimeout(() => void this.syncNow(), UPLOAD_DELAY_MS)
  }

  private async api<T>(path: string, init: { method?: string; body?: unknown } = {}, token = this.token()): Promise<{ data: T; headers: Headers }> {
    const res = await net.fetch(`${API}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'Mailowo',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    })
    if (res.status === 401) throw new Error('GitHub token is invalid or expired')
    if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`)
    return { data: (res.status === 204 ? null : await res.json()) as T, headers: res.headers }
  }

  async connect(token: string): Promise<SyncStatus> {
    token = token.trim()
    this.lastError = null
    try {
      const { data: user, headers } = await this.api<{ login: string }>('/user', {}, token)
      const scopes = headers.get('x-oauth-scopes')
      if (scopes !== null && scopes !== '' && !scopes.split(',').map((s) => s.trim()).includes('gist')) {
        throw new Error('The token needs the "gist" scope')
      }
      setPassword(TOKEN_KEY, token)
      this.st.user = user.login
      this.st.gistId = null
      this.st.remoteSeenAt = 0
      this.st.lastSyncedAt = 0
      this.save()
      await this.syncNow()
      this.start()
    } catch (err) {
      this.lastError = String((err as Error)?.message ?? err)
    }
    this.onStatus()
    return this.status()
  }

  disconnect(): SyncStatus {
    deletePassword(TOKEN_KEY)
    this.st = { gistId: null, user: null, localUpdatedAt: this.st.localUpdatedAt, lastSyncedAt: 0, remoteSeenAt: 0 }
    this.save()
    if (this.interval) clearInterval(this.interval)
    this.interval = null
    this.lastError = null
    this.onStatus()
    return this.status()
  }

  private payload(): Payload {
    const s = this.accounts.settings
    return {
      app: 'mailowo',
      version: 1,
      updatedAt: this.st.localUpdatedAt || Date.now(),
      device: hostname(),
      accounts: this.accounts.data.accounts.map((a) => ({ ...a, avatar: null })),
      settings: Object.fromEntries(SHARED_SETTINGS.map((k) => [k, s[k]])) as Partial<Settings>,
    }
  }

  private async findGist(): Promise<string | null> {
    if (this.st.gistId) return this.st.gistId
    for (let page = 1; page <= 10; page++) {
      const { data } = await this.api<Array<{ id: string; files: Record<string, unknown> }>>(`/gists?per_page=100&page=${page}`)
      const hit = data.find((g) => FILE_NAME in g.files)
      if (hit) return hit.id
      if (data.length < 100) break
    }
    return null
  }

  private async readRemote(id: string): Promise<Payload | null> {
    const { data } = await this.api<{ files: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> }>(`/gists/${id}`)
    const f = data.files[FILE_NAME]
    if (!f) return null
    let content = f.content ?? ''
    if (f.truncated && f.raw_url) content = await (await net.fetch(f.raw_url)).text()
    const p = JSON.parse(content) as Payload
    return p?.app === 'mailowo' && Array.isArray(p.accounts) ? p : null
  }

  private async upload(): Promise<void> {
    const body = { files: { [FILE_NAME]: { content: JSON.stringify(this.payload(), null, 2) } } }
    if (this.st.gistId) {
      await this.api(`/gists/${this.st.gistId}`, { method: 'PATCH', body })
    } else {
      const { data } = await this.api<{ id: string }>('/gists', {
        method: 'POST',
        body: { ...body, description: 'Mailowo settings sync (no passwords)', public: false },
      })
      this.st.gistId = data.id
    }
    this.st.remoteSeenAt = this.payload().updatedAt
  }

  private apply(remote: Payload): void {
    this.applying = true
    try {
      this.accounts.applySynced(remote.accounts.filter((a) => a && typeof a.id === 'string' && typeof a.url === 'string'))
      const patch: Partial<Settings> = {}
      for (const k of SHARED_SETTINGS) if (remote.settings?.[k] !== undefined) (patch as Record<string, unknown>)[k] = remote.settings[k]
      this.applySettings(patch)
    } finally {
      this.applying = false
    }
    this.st.localUpdatedAt = remote.updatedAt
    this.st.remoteSeenAt = remote.updatedAt
  }

  async syncNow(): Promise<SyncStatus> {
    if (!this.connected || this.busy) return this.status()
    this.busy = true
    this.onStatus()
    try {
      this.st.gistId = await this.findGist()
      const remote = this.st.gistId ? await this.readRemote(this.st.gistId) : null
      const localDirty = this.st.localUpdatedAt > this.st.lastSyncedAt
      if (!remote) {
        await this.upload()
      } else if (this.st.remoteSeenAt === 0) {
        // Pierwsze połączenie tego urządzenia: połącz listy, nic nie ginie.
        const local = this.accounts.data.accounts.map((a) => ({ ...a }))
        const key = (a: Account): string => `${a.url.replace(/\/+$/, '').toLowerCase()}|${a.name.trim().toLowerCase()}`
        const known = new Set(remote.accounts.map(key))
        const extra = local.filter((a) => !known.has(key(a)) && !remote.accounts.some((r) => r.id === a.id))
        this.apply({ ...remote, accounts: [...remote.accounts, ...extra] })
        if (extra.length) {
          this.st.localUpdatedAt = Date.now()
          await this.upload()
        }
      } else if (remote.updatedAt > this.st.remoteSeenAt && (!localDirty || remote.updatedAt >= this.st.localUpdatedAt)) {
        // Na innym urządzeniu jest nowsza wersja.
        log.info('sync: applying remote from', remote.device)
        this.apply(remote)
      } else if (localDirty) {
        await this.upload()
      }
      this.st.lastSyncedAt = Date.now()
      this.lastError = null
    } catch (err) {
      log.warn('sync failed', err)
      this.lastError = String((err as Error)?.message ?? err)
    } finally {
      this.busy = false
      this.save()
      this.onStatus()
    }
    return this.status()
  }
}
