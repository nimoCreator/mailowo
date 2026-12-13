import { app, ipcMain, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateStatus } from '../shared/types'

const { autoUpdater } = electronUpdater

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000

export function initUpdater(getWindow: () => BrowserWindow | null): void {
  let last: UpdateStatus = app.isPackaged ? { state: 'idle' } : { state: 'dev' }
  const send = (status: UpdateStatus): void => {
    last = status
    getWindow()?.webContents.send('update:status', status)
  }

  ipcMain.handle('update:status', () => last)
  ipcMain.handle('update:check', async () => {
    if (!app.isPackaged) return send({ state: 'dev' })
    await autoUpdater.checkForUpdates().catch(() => undefined)
  })
  ipcMain.handle('update:install', () => {
    if (last.state === 'ready') autoUpdater.quitAndInstall()
  })

  if (!app.isPackaged) return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }))
  autoUpdater.on('update-not-available', () => send({ state: 'latest' }))
  autoUpdater.on('update-available', (info) => send({ state: 'downloading', version: info.version }))
  autoUpdater.on('download-progress', (p) =>
    send({ state: 'downloading', version: last.state === 'downloading' ? last.version : undefined, percent: p.percent }),
  )
  autoUpdater.on('update-downloaded', (info) => send({ state: 'ready', version: info.version }))
  autoUpdater.on('error', (err) => send({ state: 'error', message: String(err?.message ?? err) }))

  const check = (): void => {
    autoUpdater.checkForUpdates().catch(() => undefined)
  }
  setTimeout(check, 5_000)
  setInterval(check, CHECK_EVERY_MS)
}
