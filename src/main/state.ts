import { app } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

export interface AppState {
  lastSeenVersion: string | null
}

const defaults: AppState = { lastSeenVersion: null }

function file(): string {
  return join(app.getPath('userData'), 'state.json')
}

export function readState(): AppState {
  try {
    return { ...defaults, ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    return { ...defaults }
  }
}

export function writeState(patch: Partial<AppState>): void {
  const next = { ...readState(), ...patch }
  mkdirSync(dirname(file()), { recursive: true })
  writeFileSync(file(), JSON.stringify(next, null, 2), 'utf8')
}
