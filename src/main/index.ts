import { app, BrowserWindow, clipboard, ipcMain, nativeImage, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { initUpdater } from './updater'
import { McpServer } from './mcp'
import { GistSync } from './sync'
import { testImap } from './mail'
import { getPassword, getWebLogin, hasPassword } from './secrets'
import { readState, writeState } from './state'
import { installCrashGuards, log } from './log'
import { AccountManager, chromeUserAgent } from './accounts'
import { TrayController } from './tray'
import type { AccountInput, AppInfo, ImapConfig, Settings } from '../shared/types'

installCrashGuards()

// Windows łączy powiadomienia z aplikacją przez te identyfikatory. Muszą być ustawione od razu i zawsze takie same:
// bez stałego CLSID Electron losuje nowy przy każdym starcie i zmienia skrót w menu Start.
if (process.platform === 'win32') {
  app.setAppUserModelId('pl.nimo.mailowo')
  app.setToastActivatorCLSID('{724DBFAF-D755-4AE1-925F-86C4A815E762}')
}

let mainWindow: BrowserWindow | null = null
let accounts: AccountManager
let tray: TrayController | null = null
let mcp: McpServer | null = null
let sync: GistSync | null = null
let quitting = false
let taskbarBadge: { image: Electron.NativeImage | null; text: string } = { image: null, text: '' }
const startHidden = process.argv.includes('--hidden')

function resolvedTheme(): 'dark' | 'light' {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
}

function pushState(): void {
  mainWindow?.webContents.send('state', accounts.state(resolvedTheme()))
  tray?.refresh()
}

function showWindow(): void {
  if (!mainWindow) createWindow()
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function applyTaskbarBadge(): void {
  if (process.platform === 'win32') mainWindow?.setOverlayIcon(taskbarBadge.image, taskbarBadge.text)
}

function createWindow(): void {
  const saved = accounts.data.window
  mainWindow = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    x: saved.x,
    y: saved.y,
    minWidth: 800,
    minHeight: 500,
    show: false,
    title: 'Mailowo',
    backgroundColor: resolvedTheme() === 'dark' ? '#101010' : '#f4f6f8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  if (saved.maximized) mainWindow.maximize()

  mainWindow.once('ready-to-show', () => {
    if (!startHidden) mainWindow?.show()
  })

  const rememberBounds = (): void => {
    if (!mainWindow || mainWindow.isMinimized()) return
    const maximized = mainWindow.isMaximized()
    const b = maximized ? accounts.data.window : mainWindow.getNormalBounds()
    accounts.data.window = { width: b.width, height: b.height, x: b.x, y: b.y, maximized }
    accounts.persist()
  }
  mainWindow.on('resize', () => {
    accounts.layout()
    rememberBounds()
  })
  mainWindow.on('move', rememberBounds)
  mainWindow.on('maximize', () => accounts.layout())
  mainWindow.on('unmaximize', () => accounts.layout())

  // Ukryte okno nie ma przycisku na pasku zadań, więc bąbelek trzeba nałożyć ponownie po pokazaniu.
  mainWindow.on('show', applyTaskbarBadge)

  mainWindow.on('close', (e) => {
    if (!quitting && accounts.settings.closeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.on('before-input-event', (e, input) => {
    if (accounts.handleShortcut(input)) e.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('did-finish-load', () => {
    accounts.select(accounts.data.activeId)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void mainWindow.loadURL(devUrl)
  else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

function applySettings(s: Settings): void {
  nativeTheme.themeSource = s.theme
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: s.autostart, args: ['--hidden'] })
  }
  void mcp?.setEnabled(s.mcpEnabled)
}

const SYNCED_KEYS: Array<keyof Settings> = ['theme', 'language', 'notifications', 'sleepAfterMin', 'checkEveryMin']

function updateSettings(patch: Partial<Settings>): void {
  const before = accounts.data.settings
  const s = { ...before, ...patch }
  s.sleepAfterMin = Math.max(0, Math.min(240, Number(s.sleepAfterMin) || 0))
  s.checkEveryMin = Math.max(1, Math.min(60, Number(s.checkEveryMin) || 5))
  if (s.language !== 'pl' && s.language !== 'en') s.language = 'en'
  if (!['dark', 'light', 'system'].includes(s.theme)) s.theme = 'dark'
  accounts.data.settings = s
  applySettings(s)
  accounts.persist()
  restartChecks()
  pushState()
  if (SYNCED_KEYS.some((k) => before[k] !== s[k])) sync?.markChanged()
}

let checkTimer: NodeJS.Timeout | null = null
function restartChecks(): void {
  if (checkTimer) clearInterval(checkTimer)
  checkTimer = setInterval(() => void accounts.checkSleeping(), accounts.settings.checkEveryMin * 60_000)
}

function registerIpc(): void {
  ipcMain.handle('app:info', (): AppInfo => ({
    version: app.getVersion(),
    lastSeenVersion: readState().lastSeenVersion,
    isPackaged: app.isPackaged,
  }))
  ipcMain.handle('app:openLogs', () => shell.openPath(join(app.getPath('userData'), 'logs')))
  ipcMain.handle('app:markVersionSeen', (_e, version: string) => writeState({ lastSeenVersion: String(version) }))

  ipcMain.handle('state:get', () => accounts.state(resolvedTheme()))
  ipcMain.handle('accounts:add', (_e, input: AccountInput) => accounts.add(input))
  ipcMain.handle('accounts:update', (_e, id: string, patch: Partial<AccountInput>) => accounts.update(id, patch))
  ipcMain.handle('accounts:remove', (_e, id: string) => accounts.remove(id))
  ipcMain.handle('accounts:reorder', (_e, ids: string[]) => accounts.reorder(ids))
  ipcMain.handle('accounts:select', (_e, id: string | null) => accounts.select(id))
  ipcMain.handle('accounts:menu', (_e, id: string) =>
    accounts.showMenu(id, (editId) => mainWindow?.webContents.send('ui:editAccount', editId)),
  )
  ipcMain.handle('settings:update', (_e, patch: Partial<Settings>) => updateSettings(patch))
  ipcMain.handle('accounts:refreshAll', () => accounts.refreshAll())
  ipcMain.handle('notify:test', () => accounts.testNotification())
  ipcMain.handle('notify:settings', async () => {
    if (process.platform === 'win32') await shell.openExternal('ms-settings:notifications')
  })
  ipcMain.handle('mcp:info', () => mcp!.info())
  ipcMain.handle('mcp:installDesktop', () => mcp!.installDesktop())
  ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(String(text)))
  ipcMain.handle('sync:status', () => sync!.status())
  ipcMain.handle('sync:connect', (_e, token: string) => sync!.connect(String(token ?? '')))
  ipcMain.handle('sync:disconnect', () => sync!.disconnect())
  ipcMain.handle('sync:now', () => sync!.syncNow())
  ipcMain.handle('imap:has', (_e, id: string) => hasPassword(String(id)))
  ipcMain.handle('weblogin:get', (_e, id: string) => {
    const w = getWebLogin(String(id))
    return w ? { user: w.user, auto: w.auto } : null
  })
  ipcMain.handle('imap:test', (_e, cfg: ImapConfig, password: string, id: string | null) =>
    testImap(cfg, password || (id ? (getPassword(id) ?? '') : '')),
  )
  ipcMain.handle('ui:overlay', (_e, open: boolean) => accounts.setOverlay(Boolean(open)))
  ipcMain.handle('ui:badge', (_e, total: number, overlayPng: string | null, trayPng: string) => {
    taskbarBadge =
      total > 0 && overlayPng
        ? { image: nativeImage.createFromDataURL(overlayPng), text: accounts.t('sidebar.unread', { n: total }) }
        : { image: null, text: '' }
    applyTaskbarBadge()
    if (process.platform === 'darwin') app.setBadgeCount(total)
    tray?.setImage(total > 0 ? trayPng : null)
  })

  // Z preloadu stron poczty.
  ipcMain.on('account:unread', (e, count: unknown) => {
    if (count === null) accounts.handleUnread(e.sender, null)
    else if (typeof count === 'number' && Number.isFinite(count) && count >= 0) accounts.handleUnread(e.sender, Math.floor(count))
  })
  ipcMain.handle('account:weblogin', (e) => accounts.webLoginFor(e.sender, e.senderFrame))
  ipcMain.on('account:weblogin-captured', (e, user: unknown, password: unknown) => {
    if (typeof user === 'string' && typeof password === 'string' && password.length <= 1000 && user.length <= 500)
      void accounts.webLoginCaptured(e.sender, e.senderFrame, user, password)
  })
  ipcMain.on('account:debug', (_e, text: string) => log.info(String(text).slice(0, 200)))
  ipcMain.on('account:avatar', (e, url: string) => {
    if (typeof url === 'string' && url.startsWith('https://')) accounts.handleAvatar(e.sender, url)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())

  app.whenReady().then(() => {
    app.userAgentFallback = chromeUserAgent()
    log.info(`Mailowo ${app.getVersion()} start${startHidden ? ' (w tle)' : ''}`)

    accounts = new AccountManager(() => mainWindow)
    mcp = new McpServer(accounts)
    mcp.repairDesktop()
    sync = new GistSync(accounts, updateSettings, () => mainWindow?.webContents.send('sync:status', sync!.status()))
    accounts.onDataChanged = () => sync?.markChanged()
    accounts.setChangeListener(pushState)
    accounts.setSettingsListener(updateSettings)
    applySettings(accounts.settings)
    nativeTheme.on('updated', pushState)

    registerIpc()
    createWindow()
    sync.start()
    tray = new TrayController(accounts, {
      show: showWindow,
      toggle: () => (mainWindow?.isVisible() && mainWindow.isFocused() ? mainWindow.hide() : showWindow()),
      quit: () => {
        quitting = true
        app.quit()
      },
      select: (id) => {
        showWindow()
        accounts.select(id)
      },
    })
    initUpdater(() => mainWindow)

    setInterval(() => {
      accounts.sweep()
      accounts.pollLive()
    }, 60_000)
    restartChecks()
    setTimeout(() => void accounts.checkSleeping(), 3_000)
  })

  app.on('before-quit', () => {
    quitting = true
    accounts?.persist(true)
    mcp?.stop()
  })
  app.on('window-all-closed', () => {
    if (quitting || !accounts?.settings.closeToTray) app.quit()
  })
}
