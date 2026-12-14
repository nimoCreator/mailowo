import { app } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import type { Account, Settings } from '../shared/types'
import { log } from './log'
import { DEFAULT_SETTINGS } from '../shared/defaults'
import { languageFromLocale } from '../shared/i18n'

export interface Persisted {
  accounts: Account[]
  settings: Settings
  activeId: string | null
  window: { width: number; height: number; x?: number; y?: number; maximized?: boolean }
}

export { DEFAULT_SETTINGS }

const DEFAULTS: Persisted = {
  accounts: [],
  settings: DEFAULT_SETTINGS,
  activeId: null,
  window: { width: 1280, height: 820 },
}

function file(): string {
  return join(app.getPath('userData'), 'mailowo.json')
}

export function load(): Persisted {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Persisted>
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      settings: {
        ...DEFAULT_SETTINGS,
        language: languageFromLocale(app.getLocale()),
        ...(raw.settings ?? {}),
      },
      activeId: raw.activeId ?? null,
      window: { ...DEFAULTS.window, ...(raw.window ?? {}) },
    }
  } catch {
    const fresh = structuredClone(DEFAULTS)
    fresh.settings.language = languageFromLocale(app.getLocale())
    return fresh
  }
}

let timer: NodeJS.Timeout | null = null
let pending: Persisted | null = null

function flush(): void {
  if (!pending) return
  try {
    mkdirSync(dirname(file()), { recursive: true })
    const tmp = file() + '.tmp'
    writeFileSync(tmp, JSON.stringify(pending, null, 2), 'utf8')
    renameSync(tmp, file())
  } catch (err) {
    log.error('save failed', err)
  }
  pending = null
}

/** Zapis z małym opóźnieniem, żeby seria zmian była jednym zapisem. */
export function save(data: Persisted): void {
  pending = data
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, 300)
}

export function saveNow(data: Persisted): void {
  pending = data
  if (timer) clearTimeout(timer)
  flush()
}
