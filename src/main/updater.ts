import { app, ipcMain, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateStatus } from '../shared/types'
import { log } from './log'

const { autoUpdater } = electronUpdater

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000
const CHECK_TIMEOUT_MS = 30 * 1000

function friendlyError(err: unknown): string {
  const msg = String((err as Error)?.message ?? err)
  if (/No published versions/i.test(msg)) return 'Nie ma jeszcze żadnej opublikowanej wersji.'
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|net::ERR_/i.test(msg)) return 'Brak połączenia z serwerem aktualizacji.'
  if (/40[34]/.test(msg)) return 'Serwer aktualizacji odmówił dostępu.'
  return 'Nie udało się sprawdzić aktualizacji.'
}

export function initUpdater(getWindow: () => BrowserWindow | null): void {
  let last: UpdateStatus = app.isPackaged ? { state: 'idle' } : { state: 'dev' }
  let timeout: NodeJS.Timeout | null = null

  const send = (status: UpdateStatus): void => {
    last = status
    if (status.state !== 'checking' && timeout) {
      clearTimeout(timeout)
      timeout = null
    }
    try {
      getWindow()?.webContents.send('update:status', status)
    } catch (err) {
      log.warn('update:status send failed', err)
    }
  }

  const check = async (): Promise<void> => {
    if (!app.isPackaged) return send({ state: 'dev' })
    if (last.state === 'checking' || last.state === 'downloading' || last.state === 'ready') return
    send({ state: 'checking' })
    // Sprawdzanie nigdy nie wisi w nieskończoność.
    timeout = setTimeout(() => {
      if (last.state === 'checking') send({ state: 'error', message: 'Serwer aktualizacji nie odpowiada.' })
    }, CHECK_TIMEOUT_MS)
    try {
      const result = await autoUpdater.checkForUpdates()
      // Gdy aktualizator jest nieaktywny, nie wysyła żadnych zdarzeń: nie zostawiaj stanu „sprawdzam”.
      if ((last as UpdateStatus).state === 'checking') {
        if (!result) send({ state: 'error', message: 'Aktualizacje nie są dostępne w tej instalacji.' })
        else if (!result.isUpdateAvailable) send({ state: 'latest' })
      }
    } catch (err) {
      log.warn('checkForUpdates failed', err)
      send({ state: 'error', message: friendlyError(err) })
    }
  }

  ipcMain.handle('update:status', () => last)
  ipcMain.handle('update:check', () => {
    void check()
  })
  ipcMain.handle('update:install', () => {
    if (last.state === 'ready') autoUpdater.quitAndInstall()
  })

  if (!app.isPackaged) return

  autoUpdater.logger = log
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-not-available', () => send({ state: 'latest' }))
  autoUpdater.on('update-available', (info) => send({ state: 'downloading', version: info.version }))
  autoUpdater.on('download-progress', (p) =>
    send({ state: 'downloading', version: last.state === 'downloading' ? last.version : undefined, percent: p.percent }),
  )
  autoUpdater.on('update-downloaded', (info) => send({ state: 'ready', version: info.version }))
  autoUpdater.on('error', (err) => {
    log.warn('autoUpdater error', err)
    send({ state: 'error', message: friendlyError(err) })
  })

  setTimeout(() => void check(), 5_000)
  setInterval(() => void check(), CHECK_EVERY_MS)
}
