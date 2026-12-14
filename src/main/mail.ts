import { ImapFlow, type SearchObject } from 'imapflow'
import { simpleParser, type AddressObject } from 'mailparser'
import type { ImapConfig, ImapTestResult } from '../shared/types'
import { log } from './log'

/** Dostęp IMAP tylko do odczytu: skrzynki otwierane w trybie readOnly, treść pobierana przez BODY.PEEK. */

export interface MessageSummary {
  id: string
  date: string | null
  from: string
  to: string
  subject: string
  seen: boolean
}

export interface MessageFull extends MessageSummary {
  cc: string
  text: string
  attachments: Array<{ filename: string; size: number; contentType: string }>
  truncated: boolean
}

const MAX_TEXT = 20_000

async function withClient<T>(cfg: ImapConfig, password: string, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: password },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  })
  client.on('error', (err) => log.warn('imap error', cfg.host, err?.message))
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.logout().catch(() => client.close())
  }
}

function friendly(err: unknown): string {
  const e = err as { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string }
  if (e?.authenticationFailed) return `Authentication failed${e.responseText ? `: ${e.responseText}` : ''}`
  if (e?.code === 'ENOTFOUND') return 'Server not found (check the IMAP host)'
  if (e?.code === 'ECONNREFUSED' || e?.code === 'ETIMEDOUT') return 'Cannot connect to the IMAP server (host/port)'
  return e?.responseText || e?.message || String(err)
}

export async function testImap(cfg: ImapConfig, password: string): Promise<ImapTestResult> {
  try {
    return await withClient(cfg, password, async (c) => {
      const boxes = await c.list()
      const st = await c.status('INBOX', { unseen: true })
      return { ok: true as const, mailboxes: boxes.length, unseen: st ? (st.unseen ?? 0) : 0 }
    })
  } catch (err) {
    return { ok: false, error: friendly(err) }
  }
}

const isGmail = (cfg: ImapConfig): boolean => /(^|\.)gmail\.com$|googlemail\.com$/i.test(cfg.host)

function addr(a: AddressObject | AddressObject[] | undefined): string {
  if (!a) return ''
  return (Array.isArray(a) ? a : [a]).map((x) => x.text).join(', ')
}

function envAddr(list: Array<{ name?: string; address?: string }> | undefined): string {
  return (list ?? []).map((x) => (x.name ? `${x.name} <${x.address ?? ''}>` : (x.address ?? ''))).join(', ')
}

export async function listMailboxes(cfg: ImapConfig, password: string): Promise<Array<{ path: string; specialUse?: string }>> {
  return withClient(cfg, password, async (c) => (await c.list()).map((b) => ({ path: b.path, specialUse: b.specialUse || undefined })))
}

export interface SearchOptions {
  query?: string
  from?: string
  subject?: string
  unreadOnly?: boolean
  sinceDays?: number
  mailbox?: string
  limit?: number
}

export async function searchMessages(cfg: ImapConfig, password: string, opts: SearchOptions): Promise<MessageSummary[]> {
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20))
  return withClient(cfg, password, async (c) => {
    let mailbox = opts.mailbox || 'INBOX'
    // W Gmailu wyszukiwanie z zapytaniem obejmuje całą pocztę (folder \All), jak w przeglądarce.
    if (!opts.mailbox && opts.query && isGmail(cfg)) {
      const all = (await c.list()).find((b) => b.specialUse === '\\All')
      if (all) mailbox = all.path
    }
    const lock = await c.getMailboxLock(mailbox, { readOnly: true })
    try {
      const q: SearchObject = {}
      if (opts.unreadOnly) q.seen = false
      if (opts.from) q.from = opts.from
      if (opts.subject) q.subject = opts.subject
      if (opts.sinceDays) q.since = new Date(Date.now() - opts.sinceDays * 86_400_000)
      if (opts.query) {
        if (isGmail(cfg)) q.gmraw = opts.query
        else q.text = opts.query
      }
      if (!Object.keys(q).length) q.all = true
      const uids = (await c.search(q, { uid: true })) || []
      const pick = uids.slice(-limit).reverse()
      if (!pick.length) return []
      const out: MessageSummary[] = []
      for await (const m of c.fetch(pick.join(','), { envelope: true, flags: true, internalDate: true }, { uid: true })) {
        out.push({
          id: `${mailbox}::${m.uid}`,
          date: (m.envelope?.date ?? m.internalDate ?? null) ? new Date(m.envelope?.date ?? m.internalDate!).toISOString() : null,
          from: envAddr(m.envelope?.from),
          to: envAddr(m.envelope?.to),
          subject: m.envelope?.subject || '(no subject)',
          seen: m.flags?.has('\\Seen') ?? false,
        })
      }
      return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    } finally {
      lock.release()
    }
  })
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function readMessage(cfg: ImapConfig, password: string, id: string): Promise<MessageFull> {
  const sep = id.lastIndexOf('::')
  if (sep < 0) throw new Error('Invalid message id')
  const mailbox = id.slice(0, sep)
  const uid = id.slice(sep + 2)
  if (!/^\d+$/.test(uid)) throw new Error('Invalid message id')
  return withClient(cfg, password, async (c) => {
    const lock = await c.getMailboxLock(mailbox, { readOnly: true })
    try {
      const m = await c.fetchOne(uid, { source: true, flags: true }, { uid: true })
      if (!m || !m.source) throw new Error('Message not found')
      const parsed = await simpleParser(m.source)
      let text = parsed.text?.trim() || (parsed.html ? htmlToText(parsed.html) : '')
      const truncated = text.length > MAX_TEXT
      if (truncated) text = text.slice(0, MAX_TEXT)
      return {
        id,
        date: parsed.date ? parsed.date.toISOString() : null,
        from: addr(parsed.from),
        to: addr(parsed.to),
        cc: addr(parsed.cc),
        subject: parsed.subject || '(no subject)',
        seen: m.flags?.has('\\Seen') ?? false,
        text,
        truncated,
        attachments: parsed.attachments.map((a) => ({ filename: a.filename ?? '(unnamed)', size: a.size, contentType: a.contentType })),
      }
    } finally {
      lock.release()
    }
  })
}
