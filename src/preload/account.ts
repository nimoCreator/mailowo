// Preload stron poczty: odczytuje liczbę nieprzeczytanych i awatar, nic więcej.
import { contextBridge, ipcRenderer } from 'electron'

// Na stronie logowania Google strona ma wyglądać jak Firefox: bez navigator.userAgentData
// (Firefox go nie ma) i bez śladów automatyzacji.
if (location.hostname === 'accounts.google.com') {
  try {
    contextBridge.executeInMainWorld({
      func: () => {
        try {
          Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true })
          Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true })
        } catch {
          /* ignore */
        }
      },
    })
  } catch {
    /* starsze Electrony */
  }
}

const arg = process.argv.find((a) => a.startsWith('--mailowo-provider='))
const providerId = arg ? arg.split('=')[1] : 'custom'

function parseNum(s: string | null | undefined): number | null {
  if (!s) return null
  const m = s.replace(/[\s .,](?=\d{3}\b)/g, '').match(/\d+/)
  return m ? Number(m[0]) : null
}

function fromTitle(): number | null {
  const t = document.title || ''
  if (!t) return null
  const m = t.match(/\((\d[\d\s .,]*)\)/) ?? t.match(/^\s*\[?(\d+)\]?\s/)
  return m ? (parseNum(m[1]) ?? 0) : 0
}

const INBOX = /^(inbox|skrzynka odbiorcza|odebrane|posteingang|boîte de réception|bandeja de entrada|posta in arrivo)/i

function outlookUnread(): number | null {
  const items = document.querySelectorAll<HTMLElement>('[role="treeitem"]')
  if (items.length === 0) return null
  for (const el of items) {
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim()
    if (INBOX.test(label)) {
      const rest = label.replace(INBOX, '')
      return parseNum(rest) ?? 0
    }
  }
  return null
}

function gmailAvatar(): string | null {
  const img = document.querySelector<HTMLImageElement>(
    'a[href^="https://accounts.google.com/SignOutOptions"] img, header a[aria-label*="@"] img',
  )
  return img?.src && img.src.startsWith('https://') ? img.src : null
}

let lastCount: number | null | undefined
let sentAvatar = false

function tick(): void {
  let count: number | null
  if (providerId === 'outlook-work' || providerId === 'outlook-personal') {
    count = outlookUnread()
  } else {
    count = fromTitle()
  }
  // Na stronach logowania nie zgłaszaj nic, żeby nie wyzerować licznika.
  const host = location.hostname
  if (/^(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com)$/.test(host)) count = null
  if (count !== null && count !== lastCount) {
    lastCount = count
    ipcRenderer.send('account:unread', count)
  }
  if (providerId === 'gmail' && !sentAvatar) {
    const a = gmailAvatar()
    if (a) {
      sentAvatar = true
      ipcRenderer.send('account:avatar', a)
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  tick()
  const titleEl = document.querySelector('title')
  if (titleEl) new MutationObserver(tick).observe(titleEl, { childList: true, characterData: true, subtree: true })
  setInterval(tick, 3000)
})
