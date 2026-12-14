export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'dev' }
  | { state: 'checking' }
  | { state: 'latest' }
  | { state: 'downloading'; version?: string; percent?: number }
  | { state: 'ready'; version: string }
  | { state: 'error'; message: string }

export interface AppInfo {
  version: string
  lastSeenVersion: string | null
  isPackaged: boolean
}

export interface MailowoApi {
  getInfo(): Promise<AppInfo>
  markVersionSeen(version: string): Promise<void>
  openLogs(): Promise<void>
  checkForUpdates(): Promise<void>
  installUpdate(): Promise<void>
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void
}
