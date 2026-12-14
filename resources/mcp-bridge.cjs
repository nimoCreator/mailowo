#!/usr/bin/env node
/*
 * Most MCP (stdio) -> Mailowo. Claude uruchamia go jako: Mailowo.exe mcp-bridge.cjs <ścieżka do mcp.json>
 * z ELECTRON_RUN_AS_NODE=1. Każdą linię JSON-RPC ze stdin przekazuje do lokalnego serwera Mailowo
 * (tylko 127.0.0.1, z tokenem) i wypisuje odpowiedź na stdout. Gdy Mailowo nie działa, uruchamia je w tle.
 */
'use strict'
const fs = require('node:fs')
const http = require('node:http')
const readline = require('node:readline')
const { spawn } = require('node:child_process')

const cfgPath = process.argv[2]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let launched = false

function readCfg() {
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
  } catch {
    return null
  }
}

function post(cfg, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: cfg.port,
        path: '/mcp',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + cfg.token,
          'content-length': Buffer.byteLength(body),
        },
        timeout: 180000,
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (c) => (data += c))
        res.on('end', () => resolve({ status: res.statusCode, body: data }))
      },
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.end(body)
  })
}

function launchMailowo() {
  if (launched) return
  launched = true
  try {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    spawn(process.execPath, ['--hidden'], { detached: true, stdio: 'ignore', env }).unref()
  } catch (err) {
    process.stderr.write('mailowo-bridge: cannot start Mailowo: ' + err + '\n')
  }
}

async function forward(body) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const cfg = readCfg()
    if (cfg) {
      try {
        const res = await post(cfg, body)
        if (res.status !== 401) return res
      } catch {
        /* serwer jeszcze nie działa */
      }
    }
    launchMailowo()
    await sleep(1000)
  }
  return null
}

function write(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n')
}

const rl = readline.createInterface({ input: process.stdin })
rl.on('line', async (line) => {
  line = line.trim()
  if (!line) return
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  const res = await forward(line)
  if (!res) {
    if (msg && msg.id !== undefined)
      write({
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32000,
          message: 'Mailowo is not running or Claude (MCP) access is turned off. Open Mailowo > Settings > Claude (MCP) and turn it on.',
        },
      })
    return
  }
  if (res.body && res.body.trim()) process.stdout.write(res.body.trim() + '\n')
})
rl.on('close', () => process.exit(0))
