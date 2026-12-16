// Preload stron poczty: odczytuje liczbę nieprzeczytanych i awatar, nic więcej.
import { contextBridge, ipcRenderer } from 'electron'

const compat = process.argv.includes('--mailowo-compat=1')

// Na każdej stronie: bez automatycznego okna „Wybierz passkey” Windowsa.
// Strony (Google, Microsoft) proszą o passkey „w tle” (conditional mediation); w Chrome to cicha
// podpowiedź, a w osadzonej przeglądarce Windows od razu pokazuje okno. Passkey dalej można wybrać ręcznie.
try {
  contextBridge.executeInMainWorld({
    func: () => {
      try {
        const PKC = (globalThis as unknown as { PublicKeyCredential?: { isConditionalMediationAvailable?: () => Promise<boolean> } })
          .PublicKeyCredential
        if (PKC) PKC.isConditionalMediationAvailable = () => Promise.resolve(false)
        const creds = navigator.credentials
        if (creds?.get) {
          const origGet = creds.get.bind(creds)
          creds.get = (opts?: CredentialRequestOptions) =>
            (opts as { mediation?: string } | undefined)?.mediation === 'conditional'
              ? new Promise<Credential | null>(() => undefined)
              : origGet(opts)
        }
      } catch {
        /* ignore */
      }
    },
  })
} catch {
  /* ignore */
}

// Strony logowania Google: spójny wygląd przeglądarki i bez natrętnego okna passkey.
if (location.hostname === 'accounts.google.com') {
  try {
    contextBridge.executeInMainWorld({
      func: (firefox: boolean) => {
        try {
          Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true })
          if (firefox) {
            // Firefox nie ma navigator.userAgentData.
            Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true })
          } else {
            // Chrome: dopisz markę „Google Chrome”, tak jak w nagłówkach.
            const P = (globalThis as unknown as { NavigatorUAData?: { prototype: object } }).NavigatorUAData?.prototype
            if (P) {
              const desc = Object.getOwnPropertyDescriptor(P, 'brands')
              const addBrand = (list: Array<{ brand: string; version: string }>, version: string) =>
                list.some((b) => b.brand === 'Google Chrome') ? list : [...list, { brand: 'Google Chrome', version }]
              if (desc?.get) {
                const get = desc.get
                Object.defineProperty(P, 'brands', {
                  configurable: true,
                  get(this: unknown) {
                    const list = get.call(this) as Array<{ brand: string; version: string }>
                    const v = list.find((b) => b.brand === 'Chromium')?.version ?? list[0]?.version ?? ''
                    return addBrand(list, v)
                  },
                })
              }
              const orig = (P as { getHighEntropyValues?: (h: string[]) => Promise<Record<string, unknown>> }).getHighEntropyValues
              if (orig) {
                Object.defineProperty(P, 'getHighEntropyValues', {
                  configurable: true,
                  value: async function (this: unknown, hints: string[]) {
                    const r = await orig.call(this, hints)
                    if (Array.isArray(r.brands)) {
                      const v = (r.brands as Array<{ brand: string; version: string }>).find((b) => b.brand === 'Chromium')?.version ?? ''
                      r.brands = addBrand(r.brands as Array<{ brand: string; version: string }>, v)
                    }
                    if (Array.isArray(r.fullVersionList)) {
                      const v = (r.fullVersionList as Array<{ brand: string; version: string }>).find((b) => b.brand === 'Chromium')?.version ?? ''
                      r.fullVersionList = addBrand(r.fullVersionList as Array<{ brand: string; version: string }>, v)
                    }
                    return r
                  },
                })
              }
            }
          }
        } catch {
          /* ignore */
        }
      },
      args: [compat],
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

const UNREAD_WORD = '(unread|nieprzeczyt\\w*|ungelesen\\w*|non lus?|no le[ií]dos?|non lett[ie])'
const NUM_BEFORE = new RegExp(`(\\d[\\d\\s.,]*)\\s*${UNREAD_WORD}`, 'i')
const NUM_AFTER = new RegExp(`${UNREAD_WORD}\\D{0,4}(\\d[\\d\\s.,]*)`, 'i')
let lastLabel = ''

/** Liczba nieprzeczytanych w Odebranych: tylko liczba podpisana jako „nieprzeczytane” albo plakietka przy folderze. */
function outlookUnread(): number | null {
  const items = document.querySelectorAll<HTMLElement>('[role="treeitem"]')
  if (items.length === 0) return null
  for (const el of items) {
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim()
    const name = (label || el.textContent || '').trim()
    if (!INBOX.test(name)) continue
    if (label !== lastLabel) {
      lastLabel = label
      ipcRenderer.send('account:debug', `outlook inbox label: ${label.slice(0, 120)}`)
    }
    const before = label.match(NUM_BEFORE)
    if (before) return parseNum(before[1]) ?? 0
    const after = label.match(NUM_AFTER)
    if (after) return parseNum(after[2]) ?? 0
    // Plakietka z samą liczbą przy nazwie folderu (bez łącznej liczby elementów).
    for (const span of el.querySelectorAll<HTMLElement>('span, div')) {
      if (span.children.length === 0 && /^\d{1,6}$/.test((span.textContent || '').trim())) return Number(span.textContent!.trim())
    }
    return 0
  }
  return null
}

/** Gmail: licznik Odebranych także wtedy, gdy otwarty jest inny folder (tytuł strony nie ma wtedy liczby). */
function gmailUnread(): number | null {
  const hash = location.hash.replace(/^#/, '')
  const inInbox = hash === '' || hash === 'inbox' || hash.startsWith('inbox/')
  const t = document.title || ''
  if (inInbox || /\(\d[\d\s.,]*\)/.test(t)) return fromTitle()
  const link = document.querySelector<HTMLAnchorElement>('a[href$="#inbox"]')
  if (!link) return null
  const fromLabel = parseNum(link.getAttribute('aria-label') || link.title)
  if (fromLabel !== null) return fromLabel
  const badge = link.closest('.TO')?.querySelector('.bsU')
  return parseNum(badge?.textContent) ?? 0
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
  } else if (providerId === 'gmail') {
    count = gmailUnread()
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

// ---------- zapamiętane logowanie (własne poczty, np. Roundcube) ----------

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return false
  const st = getComputedStyle(el)
  return st.visibility !== 'hidden' && st.display !== 'none'
}

function passwordField(): HTMLInputElement | null {
  for (const el of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
    if (!el.disabled && !el.readOnly && visible(el)) return el
  }
  return null
}

/** Pole loginu: w tym samym formularzu, przed polem hasła. */
function userField(pass: HTMLInputElement): HTMLInputElement | null {
  const scope: ParentNode = pass.form ?? document
  const inputs = [...scope.querySelectorAll<HTMLInputElement>('input')].filter(
    (el) => /^(text|email|tel|)$/.test(el.type) && !el.disabled && visible(el),
  )
  const before = inputs.filter((el) => el.compareDocumentPosition(pass) & Node.DOCUMENT_POSITION_FOLLOWING)
  const named = before.find((el) => el.autocomplete === 'username' || /user|login|mail|email/i.test(el.name + ' ' + el.id))
  return named ?? before[before.length - 1] ?? null
}

function setValue(el: HTMLInputElement, value: string): void {
  el.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function submitForm(pass: HTMLInputElement): void {
  const form = pass.form
  const button =
    (form ?? document).querySelector<HTMLElement>('button[type="submit"], input[type="submit"]') ??
    (form ? form.querySelector<HTMLElement>('button:not([type])') : null)
  if (button && visible(button)) button.click()
  else if (form) form.requestSubmit()
  else pass.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
}

let filledField: HTMLInputElement | null = null
let asking = false

async function tryFill(): Promise<void> {
  const pass = passwordField()
  if (!pass || pass === filledField || asking || pass.value) return
  asking = true
  try {
    const login = (await ipcRenderer.invoke('account:weblogin')) as { user: string; password: string; submit: boolean } | null
    filledField = pass
    if (!login) return
    const user = userField(pass)
    if (user && login.user && !user.value) setValue(user, login.user)
    setValue(pass, login.password)
    if (login.submit) setTimeout(() => submitForm(pass), 400)
  } finally {
    asking = false
  }
}

let lastSent = ''
function capture(): void {
  const pass = passwordField()
  if (!pass || !pass.value) return
  const user = userField(pass)?.value.trim() ?? ''
  const key = user + '\u0000' + pass.value
  if (key === lastSent) return
  lastSent = key
  ipcRenderer.send('account:weblogin-captured', user, pass.value)
}

if (providerId === 'custom') {
  window.addEventListener('DOMContentLoaded', () => {
    void tryFill()
    // Formularz logowania może pojawić się później (strony z JavaScriptem).
    let pending = false
    new MutationObserver(() => {
      if (pending) return
      pending = true
      setTimeout(() => {
        pending = false
        void tryFill()
      }, 300)
    }).observe(document.documentElement, { childList: true, subtree: true })
  })
  document.addEventListener('submit', capture, true)
  document.addEventListener(
    'click',
    (e) => {
      const t = (e.target as HTMLElement | null)?.closest('button, input[type="submit"], [role="button"]')
      if (t) capture()
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && (e.target as HTMLElement | null)?.tagName === 'INPUT') capture()
    },
    true,
  )
}
