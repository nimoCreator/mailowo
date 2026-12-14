import { app } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Prosty log do %APPDATA%/Mailowo/logs/main.log, żeby dało się zdiagnozować problemy u użytkownika.
function write(level: string, args: unknown[]): void {
  const line = `${new Date().toISOString()} [${level}] ${args
    .map((a) => (a instanceof Error ? (a.stack ?? a.message) : typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ')}\n`
  try {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'main.log'), line, 'utf8')
  } catch {
    // log nie może wywrócić aplikacji
  }
  if (!app.isPackaged) console.log(line.trimEnd())
}

export const log = {
  info: (...args: unknown[]) => write('info', args),
  warn: (...args: unknown[]) => write('warn', args),
  error: (...args: unknown[]) => write('error', args),
  debug: (...args: unknown[]) => write('debug', args),
}

// Żaden nieobsłużony błąd nie może pokazać okna błędu Windows ani zablokować aplikacji.
export function installCrashGuards(): void {
  process.on('uncaughtException', (err) => log.error('uncaughtException', err))
  process.on('unhandledRejection', (reason) => log.error('unhandledRejection', reason))
}
