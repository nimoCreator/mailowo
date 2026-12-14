import { Menu, Tray, nativeImage, type NativeImage } from 'electron'
import iconPath from './icon.png?asset'
import type { AccountManager } from './accounts'

export class TrayController {
  private tray: Tray
  private base: NativeImage

  constructor(
    private accounts: AccountManager,
    private actions: { show: () => void; toggle: () => void; quit: () => void; select: (id: string) => void },
  ) {
    this.base = nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 })
    this.tray = new Tray(this.base)
    this.tray.setToolTip('Mailowo')
    this.tray.on('click', () => this.actions.toggle())
    this.refresh()
  }

  setImage(png: string | null): void {
    const img = png ? nativeImage.createFromDataURL(png) : this.base
    this.tray.setImage(img.isEmpty() ? this.base : img)
  }

  refresh(): void {
    const total = this.accounts.total()
    this.tray.setToolTip(total ? `Mailowo: ${total} nieprzeczytanych` : 'Mailowo')
    const state = this.accounts.state('dark')
    const accountItems = state.accounts.map((a) => {
      const n = state.unread[a.id]
      return { label: n ? `${a.name}  (${n})` : a.name, click: () => this.actions.select(a.id) }
    })
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Otwórz Mailowo', click: () => this.actions.show() },
        ...(accountItems.length ? [{ type: 'separator' as const }, ...accountItems] : []),
        { type: 'separator' },
        {
          label: 'Powiadomienia',
          type: 'checkbox',
          checked: state.settings.notifications,
          click: (item) => this.accounts.updateSettingsFromTray({ notifications: item.checked }),
        },
        { type: 'separator' },
        { label: 'Zakończ', click: () => this.actions.quit() },
      ]),
    )
  }

  destroy(): void {
    this.tray.destroy()
  }
}
