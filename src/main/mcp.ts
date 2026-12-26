import { app } from 'electron'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join, win32 } from 'node:path'
import type { Account, McpInfo } from '../shared/types'
import type { AccountManager } from './accounts'
import { getPassword } from './secrets'
import { readMessage, searchMessages, listMailboxes } from './mail'
import { log } from './log'

/**
 * Lokalny serwer MCP: Claude (Desktop / Code) łączy się przez mcp-bridge.cjs (stdio),
 * a most przekazuje JSON-RPC tutaj. Słucha tylko na 127.0.0.1 i wymaga tokenu z pliku mcp.json.
 * Wszystkie narzędzia są tylko do odczytu.
 */

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const cfgFile = (): string => join(app.getPath('userData'), 'mcp.json')

function bridgePath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'mcp-bridge.cjs') : join(app.getAppPath(), 'resources', 'mcp-bridge.cjs')
}

type Json = Record<string, unknown>
type Tool = {
  name: string
  description: string
  inputSchema: Json
  run: (args: Json) => Promise<unknown>
}

class ToolError extends Error {}

export class McpServer {
  private server: Server | null = null
  private token = ''

  constructor(private accounts: AccountManager) {}

  get running(): boolean {
    return !!this.server?.listening
  }

  async setEnabled(on: boolean): Promise<void> {
    if (on && !this.server) await this.start()
    if (!on && this.server) this.stop()
  }

  private start(): Promise<void> {
    this.token = randomBytes(32).toString('hex')
    const server = createServer((req, res) => void this.handle(req, res))
    this.server = server
    return new Promise((resolve) => {
      server.once('error', (err) => {
        log.error('mcp server error', err)
        this.server = null
        resolve()
      })
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        const port = typeof addr === 'object' && addr ? addr.port : 0
        try {
          mkdirSync(dirname(cfgFile()), { recursive: true })
          writeFileSync(cfgFile() + '.tmp', JSON.stringify({ port, token: this.token, pid: process.pid }), { mode: 0o600 })
          renameSync(cfgFile() + '.tmp', cfgFile())
        } catch (err) {
          log.error('mcp.json write failed', err)
        }
        log.info('mcp server on port', port)
        resolve()
      })
    })
  }

  stop(): void {
    this.server?.close()
    this.server = null
    try {
      rmSync(cfgFile(), { force: true })
    } catch {
      /* nic */
    }
  }

  // ---------- konfiguracja dla Claude ----------

  private serverEntry(): { command: string; args: string[]; env: Record<string, string> } {
    return { command: process.execPath, args: [bridgePath(), cfgFile()], env: { ELECTRON_RUN_AS_NODE: '1' } }
  }

  /** Pliki konfiguracji Claude Desktop (zwykła instalacja i wersja ze Sklepu Microsoft). */
  private desktopConfigPaths(): string[] {
    const paths = [join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json')]
    const local = process.env.LOCALAPPDATA
    if (process.platform === 'win32' && local) {
      try {
        for (const d of readdirSync(join(local, 'Packages'))) {
          if (/^(AnthropicPBC\.)?Claude_/i.test(d)) paths.push(join(local, 'Packages', d, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'))
        }
      } catch {
        /* brak */
      }
    }
    return paths
  }

  info(): McpInfo {
    const entry = this.serverEntry()
    const q = (s: string): string => `"${s}"`
    return {
      enabled: this.accounts.settings.mcpEnabled,
      running: this.running,
      desktopConfig: JSON.stringify({ mcpServers: { mailowo: entry } }, null, 2),
      codeCommand: `claude mcp add mailowo --scope user -e ELECTRON_RUN_AS_NODE=1 -- ${[entry.command, ...entry.args].map(q).join(' ')}`,
      desktopInstalled: this.desktopConfigPaths().some((p) => {
        try {
          return !!JSON.parse(readFileSync(p, 'utf8'))?.mcpServers?.mailowo
        } catch {
          return false
        }
      }),
    }
  }

  /** Dopisuje Mailowo do konfiguracji Claude Desktop (z kopią zapasową). */
  installDesktop(): { ok: boolean; path?: string; error?: string } {
    const targets = this.desktopConfigPaths().filter((p, i) => i === 0 || existsSync(dirname(p)))
    let written: string | undefined
    try {
      for (const p of targets) {
        let cfg: Json = {}
        if (existsSync(p)) {
          const raw = readFileSync(p, 'utf8')
          cfg = raw.trim() ? (JSON.parse(raw) as Json) : {}
          copyFileSync(p, p + '.mailowo-backup')
        }
        const servers = (cfg.mcpServers as Json | undefined) ?? {}
        servers.mailowo = this.serverEntry()
        cfg.mcpServers = servers
        mkdirSync(dirname(p), { recursive: true })
        writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf8')
        written = p
      }
      return { ok: true, path: written }
    } catch (err) {
      log.error('installDesktop failed', err)
      return { ok: false, error: String((err as Error)?.message ?? err) }
    }
  }

  /** Gdy instalacja zmieniła folder, wpis w Claude Desktop wskazuje na nieistniejący plik: popraw go. */
  repairDesktop(): void {
    if (process.platform !== 'win32' || !app.isPackaged) return
    for (const p of this.desktopConfigPaths()) {
      try {
        if (!existsSync(p)) continue
        const cfg = JSON.parse(readFileSync(p, 'utf8')) as Json
        const entry = (cfg.mcpServers as Record<string, Json> | undefined)?.mailowo
        const command = String(entry?.command ?? '')
        if (!entry || win32.basename(command).toLowerCase() !== 'mailowo.exe' || existsSync(command)) continue
        copyFileSync(p, p + '.mailowo-backup')
        const { command: exe, args } = this.serverEntry()
        Object.assign(entry, { command: exe, args })
        writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf8')
        log.info('Claude Desktop config: poprawiona ścieżka Mailowo', p)
      } catch (err) {
        log.warn('repairDesktop failed', p, err)
      }
    }
  }

  // ---------- HTTP ----------

  private authorized(req: IncomingMessage): boolean {
    const got = Buffer.from(String(req.headers.authorization ?? ''))
    const want = Buffer.from(`Bearer ${this.token}`)
    return got.length === want.length && timingSafeEqual(got, want)
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(404).end()
      return
    }
    if (!this.authorized(req)) {
      res.writeHead(401).end()
      return
    }
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 1_000_000) {
        res.writeHead(413).end()
        return
      }
    }
    let msg: Json | Json[]
    try {
      msg = JSON.parse(body)
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' }).end(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }),
      )
      return
    }
    const batch = Array.isArray(msg) ? msg : [msg]
    const out = (await Promise.all(batch.map((m) => this.dispatch(m)))).filter((r): r is Json => r !== null)
    if (!out.length) {
      res.writeHead(202).end()
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Array.isArray(msg) ? out : out[0]))
  }

  private async dispatch(m: Json): Promise<Json | null> {
    const id = m.id as string | number | undefined
    const method = String(m.method ?? '')
    const params = (m.params as Json) ?? {}
    if (id === undefined) return null // powiadomienie
    const ok = (result: unknown): Json => ({ jsonrpc: '2.0', id, result })
    const fail = (code: number, message: string): Json => ({ jsonrpc: '2.0', id, error: { code, message } })
    try {
      switch (method) {
        case 'initialize': {
          const asked = String(params.protocolVersion ?? '')
          return ok({
            protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[1],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'mailowo', title: 'Mailowo', version: app.getVersion() },
            instructions:
              'Mailowo gives read-only access to the email accounts the user added in the Mailowo app. ' +
              'Start with list_accounts or get_unread. Gmail accounts signed in to Mailowo show unread messages without setup; ' +
              'search_messages, read_message and list_mailboxes need IMAP access configured for that account in Mailowo. ' +
              'Never claim to have sent, deleted or modified mail: these tools cannot do that.',
          })
        }
        case 'ping':
          return ok({})
        case 'tools/list':
          return ok({ tools: this.tools().map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } })) })
        case 'tools/call': {
          const tool = this.tools().find((t) => t.name === params.name)
          if (!tool) return fail(-32602, `Unknown tool: ${String(params.name)}`)
          try {
            const result = await tool.run((params.arguments as Json) ?? {})
            return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] })
          } catch (err) {
            const message = err instanceof ToolError ? err.message : `Error: ${String((err as Error)?.message ?? err)}`
            if (!(err instanceof ToolError)) log.warn('mcp tool failed', tool.name, err)
            return ok({ content: [{ type: 'text', text: message }], isError: true })
          }
        }
        case 'resources/list':
          return ok({ resources: [] })
        case 'prompts/list':
          return ok({ prompts: [] })
        default:
          return fail(-32601, `Method not found: ${method}`)
      }
    } catch (err) {
      log.error('mcp dispatch', err)
      return fail(-32603, 'Internal error')
    }
  }

  // ---------- narzędzia ----------

  private findAccount(ref: unknown): Account {
    const accounts = this.accounts.data.accounts
    const s = String(ref ?? '').trim().toLowerCase()
    const hit =
      accounts.find((a) => a.id === ref) ??
      accounts.find((a) => a.name.toLowerCase() === s) ??
      accounts.find((a) => a.imap?.user.toLowerCase() === s) ??
      accounts.find((a) => a.name.toLowerCase().includes(s))
    if (!s || !hit) throw new ToolError(`Account not found: "${String(ref ?? '')}". Use list_accounts to see account names.`)
    return hit
  }

  private imapFor(a: Account): { cfg: NonNullable<Account['imap']>; pw: string } {
    const pw = getPassword(a.id)
    if (!a.imap || !pw)
      throw new ToolError(
        `Account "${a.name}" has no IMAP access configured. The user can add it in Mailowo: right-click the account > Edit account > "Access for Claude (IMAP)".`,
      )
    return { cfg: a.imap, pw }
  }

  private tools(): Tool[] {
    const accountProp = { type: 'string', description: 'Account name (as shown in Mailowo), IMAP login or account id.' }
    return [
      {
        name: 'list_accounts',
        description: 'List the email accounts in Mailowo with their unread counts and what Claude can read from each.',
        inputSchema: { type: 'object', properties: {} },
        run: async () =>
          this.accounts.data.accounts.map((a) => ({
            name: a.name,
            id: a.id,
            provider: a.provider,
            unread: this.accounts.unreadOf(a.id),
            imap: !!(a.imap && getPassword(a.id)),
            canListUnread: a.provider === 'gmail' || !!(a.imap && getPassword(a.id)),
          })),
      },
      {
        name: 'get_unread',
        description:
          'Get unread messages (sender, subject, snippet/date) from one account or all accounts. Good for a daily summary. Gmail works without setup when signed in to Mailowo; other accounts need IMAP.',
        inputSchema: {
          type: 'object',
          properties: { account: { ...accountProp, description: 'Optional. Omit to check all accounts.' }, limit: { type: 'number', description: 'Max messages per account (default 10, max 30).' } },
        },
        run: async (args) => {
          const limit = Math.max(1, Math.min(30, Number(args.limit) || 10))
          const list = args.account ? [this.findAccount(args.account)] : this.accounts.data.accounts
          const out = []
          for (const a of list) {
            const entry: Json = { account: a.name, unreadCount: this.accounts.unreadOf(a.id) }
            try {
              const pw = a.imap ? getPassword(a.id) : null
              if (a.imap && pw) {
                const msgs = await searchMessages(a.imap, pw, { unreadOnly: true, limit })
                entry.messages = msgs
              } else if (a.provider === 'gmail') {
                const feed = await this.accounts.fetchGmailFeed(a)
                entry.unreadCount = feed.count ?? entry.unreadCount
                entry.messages = feed.entries.slice(0, limit).map((e) => ({ from: e.email ? `${e.author} <${e.email}>` : e.author, subject: e.title, snippet: e.summary, date: e.issued }))
              } else {
                entry.note = 'Only the unread count is available. Configure IMAP for this account in Mailowo to read messages.'
              }
            } catch (err) {
              entry.error = String((err as Error)?.message ?? err)
            }
            out.push(entry)
          }
          return out
        },
      },
      {
        name: 'search_messages',
        description:
          'Search messages in an account via IMAP (read-only). For Gmail, "query" uses Gmail search syntax (e.g. "from:bank newer_than:7d") over all mail. For other servers it is a full-text search in the mailbox (default INBOX). Returns ids for read_message.',
        inputSchema: {
          type: 'object',
          properties: {
            account: accountProp,
            query: { type: 'string', description: 'Search text (Gmail search syntax for Gmail).' },
            from: { type: 'string' },
            subject: { type: 'string' },
            unread_only: { type: 'boolean' },
            since_days: { type: 'number', description: 'Only messages from the last N days.' },
            mailbox: { type: 'string', description: 'Mailbox/folder path, default INBOX (use list_mailboxes).' },
            limit: { type: 'number', description: 'Max results (default 20, max 50).' },
          },
          required: ['account'],
        },
        run: async (args) => {
          const a = this.findAccount(args.account)
          const { cfg, pw } = this.imapFor(a)
          return searchMessages(cfg, pw, {
            query: args.query ? String(args.query) : undefined,
            from: args.from ? String(args.from) : undefined,
            subject: args.subject ? String(args.subject) : undefined,
            unreadOnly: !!args.unread_only,
            sinceDays: Number(args.since_days) || undefined,
            mailbox: args.mailbox ? String(args.mailbox) : undefined,
            limit: Number(args.limit) || undefined,
          })
        },
      },
      {
        name: 'read_message',
        description: 'Read the full text of one message (headers, plain text body, attachment names). Does not mark it as read.',
        inputSchema: {
          type: 'object',
          properties: { account: accountProp, id: { type: 'string', description: 'Message id from search_messages or get_unread.' } },
          required: ['account', 'id'],
        },
        run: async (args) => {
          const a = this.findAccount(args.account)
          const { cfg, pw } = this.imapFor(a)
          return readMessage(cfg, pw, String(args.id ?? ''))
        },
      },
      {
        name: 'list_mailboxes',
        description: 'List folders/labels of an account (IMAP).',
        inputSchema: { type: 'object', properties: { account: accountProp }, required: ['account'] },
        run: async (args) => {
          const a = this.findAccount(args.account)
          const { cfg, pw } = this.imapFor(a)
          return listMailboxes(cfg, pw)
        },
      },
    ]
  }
}
