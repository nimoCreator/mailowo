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

export function setPassword(accountId: string, password: string): void {
  if (!canEncrypt()) throw new Error('encryption unavailable')
  const all = readAll()
  all[accountId] = safeStorage.encryptString(password).toString('base64')
  writeAll(all)
}

export function getPassword(accountId: string): string | null {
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
  return !!readAll()[accountId]
}

export function deletePassword(accountId: string): void {
  const all = readAll()
  if (!(accountId in all)) return
  delete all[accountId]
  writeAll(all)
}
