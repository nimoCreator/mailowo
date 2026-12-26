import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { MailowoApi, SyncStatus, UiState, UpdateStatus } from '../shared/types'

function subscribe<T>(channel: string, cb: (v: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, v: T): void => cb(v)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: MailowoApi = {
  getInfo: () => ipcRenderer.invoke('app:info'),
  markVersionSeen: (version) => ipcRenderer.invoke('app:markVersionSeen', version),
  openLogs: () => ipcRenderer.invoke('app:openLogs'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb) => {
    const off = subscribe<UpdateStatus>('update:status', cb)
    ipcRenderer.invoke('update:status').then(cb)
    return off
  },

  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => subscribe<UiState>('state', cb),
  onEditAccount: (cb) => subscribe<string>('ui:editAccount', cb),
  addAccount: (input) => ipcRenderer.invoke('accounts:add', input),
  updateAccount: (id, patch) => ipcRenderer.invoke('accounts:update', id, patch),
  removeAccount: (id) => ipcRenderer.invoke('accounts:remove', id),
  reorderAccounts: (ids) => ipcRenderer.invoke('accounts:reorder', ids),
  selectAccount: (id) => ipcRenderer.invoke('accounts:select', id),
  showAccountMenu: (id) => ipcRenderer.invoke('accounts:menu', id),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  refreshAll: () => ipcRenderer.invoke('accounts:refreshAll'),
  openNotificationSettings: () => ipcRenderer.invoke('notify:settings'),
  testNotification: () => ipcRenderer.invoke('notify:test'),
  getMcpInfo: () => ipcRenderer.invoke('mcp:info'),
  installMcpDesktop: () => ipcRenderer.invoke('mcp:installDesktop'),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  testImap: (config, password, accountId) => ipcRenderer.invoke('imap:test', config, password, accountId),
  hasImapPassword: (accountId) => ipcRenderer.invoke('imap:has', accountId),
  getWebLogin: (accountId) => ipcRenderer.invoke('weblogin:get', accountId),
  getSyncStatus: () => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (cb) => subscribe<SyncStatus>('sync:status', cb),
  syncConnect: (token) => ipcRenderer.invoke('sync:connect', token),
  syncDisconnect: () => ipcRenderer.invoke('sync:disconnect'),
  syncNow: () => ipcRenderer.invoke('sync:now'),
  setOverlay: (open) => ipcRenderer.invoke('ui:overlay', open),
  setBadge: (total, overlayPng, trayPng) => ipcRenderer.invoke('ui:badge', total, overlayPng, trayPng),
}

contextBridge.exposeInMainWorld('mailowo', api)
