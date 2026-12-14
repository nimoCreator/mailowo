import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { initUpdater } from './updater'
import { readState, writeState } from './state'
import { installCrashGuards, log } from './log'
import type { AppInfo } from '../shared/types'

installCrashGuards()

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 500,
    show: false,
    title: 'Mailowo',
    backgroundColor: '#17181b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Linki zawsze w domyślnej przeglądarce.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('pl.nimo.mailowo')
    nativeTheme.themeSource = 'dark'
    log.info(`Mailowo ${app.getVersion()} start`)

    ipcMain.handle('app:info', (): AppInfo => ({
      version: app.getVersion(),
      lastSeenVersion: readState().lastSeenVersion,
      isPackaged: app.isPackaged,
    }))
    ipcMain.handle('app:openLogs', () => shell.openPath(join(app.getPath('userData'), 'logs')))
    ipcMain.handle('app:markVersionSeen', (_e, version: string) => {
      writeState({ lastSeenVersion: String(version) })
    })

    createWindow()
    initUpdater(() => mainWindow)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
