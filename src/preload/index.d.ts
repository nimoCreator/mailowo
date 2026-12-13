import type { MailowoApi } from '../shared/types'

declare global {
  interface Window {
    mailowo: MailowoApi
  }
}

export {}
