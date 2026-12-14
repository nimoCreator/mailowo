import type { ProviderId } from './types'

export interface ProviderInfo {
  id: ProviderId
  label: string
  url: string
  color: string
  /** Hosty, które mogą otwierać okna w aplikacji (logowanie, podgląd wiadomości). */
  inAppHosts: string[]
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    url: 'https://mail.google.com/mail/u/0/',
    color: '#ea4335',
    inAppHosts: ['google.com', 'gstatic.com', 'googleusercontent.com'],
  },
  {
    id: 'outlook-work',
    label: 'Outlook (praca lub szkoła)',
    url: 'https://outlook.office.com/mail/',
    color: '#0f6cbd',
    inAppHosts: ['office.com', 'office365.com', 'outlook.com', 'live.com', 'microsoftonline.com', 'microsoft.com', 'cloud.microsoft', 'microsoft365.com', 'msauth.net', 'msftauth.net', 'sharepoint.com'],
  },
  {
    id: 'outlook-personal',
    label: 'Outlook.com / Hotmail',
    url: 'https://outlook.live.com/mail/',
    color: '#0f6cbd',
    inAppHosts: ['office.com', 'office365.com', 'outlook.com', 'live.com', 'microsoftonline.com', 'microsoft.com', 'cloud.microsoft', 'microsoft365.com', 'msauth.net', 'msftauth.net', 'sharepoint.com'],
  },
  {
    id: 'custom',
    label: 'Inna poczta (adres WWW)',
    url: '',
    color: '#7c5cff',
    inAppHosts: [],
  },
]

export function provider(id: ProviderId): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1]
}

export const COLORS = ['#ea4335', '#f29900', '#188038', '#0f6cbd', '#7c5cff', '#d01884', '#00838f', '#5f6368']
