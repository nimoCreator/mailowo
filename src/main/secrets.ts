import { app, safeStorage } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { log } from './log'

/**
 * Hasła IMAP, zaszyfrowane przez system (Windows: DPAPI, ten sam mechanizm co Menedżer poświadczeń).
 * Osobny plik, żeby nigdy nie trafiły do synchronizacji ustawień.
 */
const file = (): string => join(app.getPath('userData'), 'secrets.json')

function readAll(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(file(), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

function writeAll(data: Record<string, string>): void {
  mkdirSync(dirname(file()), { recursive: true })
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, file())
}

export function canEncrypt(): boolean {
  return safeStorage.isEncryptionAvailable()
}

/** Gdy system nie daje szyfrowania (np. Linux bez pęku kluczy): tylko w pamięci, do końca sesji. */
const memory = new Map<string, string>()

export function setPassword(accountId: string, password: string): void {
  if (!canEncrypt()) {
    log.warn('safeStorage unavailable: secret kept in memory only')
    memory.set(accountId, password)
    return
  }
  const all = readAll()
  all[accountId] = safeStorage.encryptString(password).toString('base64')
  writeAll(all)
}

export function getPassword(accountId: string): string | null {
  if (memory.has(accountId)) return memory.get(accountId)!
  const v = readAll()[accountId]
  if (!v) return null
  try {
    return safeStorage.decryptString(Buffer.from(v, 'base64'))
  } catch (err) {
    log.warn('decrypt failed', err)
    return null
  }
}

export function hasPassword(accountId: string): boolean {
  return memory.has(accountId) || !!readAll()[accountId]
}

export function deletePassword(accountId: string): void {
  memory.delete(accountId)
  const all = readAll()
  if (!(accountId in all)) return
  delete all[accountId]
  writeAll(all)
}

// ---------- logowanie do strony poczty (webmail) ----------

export interface WebLogin {
  user: string
  password: string
  /** Automatycznie wyślij formularz po wypełnieniu. */
  auto: boolean
}

const webKey = (accountId: string): string => `web:${accountId}`

export function getWebLogin(accountId: string): WebLogin | null {
  const raw = getPassword(webKey(accountId))
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<WebLogin>
    if (typeof v.password !== 'string' || !v.password) return null
    return { user: typeof v.user === 'string' ? v.user : '', password: v.password, auto: v.auto !== false }
  } catch {
    return null
  }
}

export function setWebLogin(accountId: string, login: WebLogin): void {
  setPassword(webKey(accountId), JSON.stringify(login))
}

export function deleteWebLogin(accountId: string): void {
  deletePassword(webKey(accountId))
}
