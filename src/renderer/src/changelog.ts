import raw from '@root/CHANGELOG.md?raw'

export interface ChangelogEntry {
  version: string
  date: string
  changes: string[]
}

const HEADER = /^##\s*\[([^\]]+)\]\s*-\s*(\d{4}-\d{2}-\d{2})\s*$/

export function parseChangelog(text: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null
  for (const line of text.split(/\r?\n/)) {
    const header = HEADER.exec(line)
    if (header) {
      current = { version: header[1], date: header[2], changes: [] }
      entries.push(current)
      continue
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line)
    if (current && item) current.changes.push(item[1].trim())
  }
  return entries
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

export const changelog: ChangelogEntry[] = parseChangelog(raw)
