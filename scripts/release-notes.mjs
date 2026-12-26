// Wycina z CHANGELOG.md sekcję dla wersji z package.json i zapisuje ją do release-notes.md.
// Dla aplikacji na telefon: node ../scripts/release-notes.mjs <wersja>, uruchomione w mobile/.
// Kończy się błędem, gdy sekcji brak, żeby nie wydać wersji bez opisu.
import { readFileSync, writeFileSync } from 'node:fs'

const version = process.argv[2] ?? JSON.parse(readFileSync('package.json', 'utf8')).version
const lines = readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/)
const start = lines.findIndex((l) => l.startsWith(`## [${version}]`))
if (start === -1) {
  console.error(`Brak sekcji ## [${version}] w CHANGELOG.md`)
  process.exit(1)
}
const date = /- (\d{4}-\d{2}-\d{2})/.exec(lines[start])?.[1] ?? ''
let end = lines.findIndex((l, i) => i > start && l.startsWith('## ['))
if (end === -1) end = lines.length
const body = lines.slice(start + 1, end).join('\n').trim()
writeFileSync('release-notes.md', `Released: ${date}\n\n${body}\n`)
console.log(`release-notes.md dla ${version} (${date})`)
