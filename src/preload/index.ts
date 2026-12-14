import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { MailowoApi, UpdateStatus } from '../shared/types'

const api: MailowoApi = {
  getInfo: () => ipcRenderer.invoke('app:info'),
  markVersionSeen: (version) => ipcRenderer.invoke('app:markVersionSeen', version),
  openLogs: () => ipcRenderer.invoke('app:openLogs'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb) => {
    const listener = (_e: IpcRendererEvent, status: UpdateStatus): void => cb(status)
    ipcRenderer.on('update:status', listener)
    ipcRenderer.invoke('update:status').then(cb)
    return () => ipcRenderer.removeListener('update:status', listener)
  },
}

contextBridge.exposeInMainWorld('mailowo', api)
