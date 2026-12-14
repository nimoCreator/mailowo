# Mailowo

Wszystkie skrzynki pocztowe (Gmail, Outlook i dowolna poczta przez WWW) w jednym oknie na Windows, z licznikami nowych maili.

Stack: Electron + TypeScript + Vue 3 (electron-vite), instalator NSIS przez electron-builder, auto-aktualizacje przez electron-updater.

## Start

```powershell
npm install
npm run dev        # aplikacja z hot reloadem
npm run typecheck  # sprawdzenie typów
npm run dist       # instalator do dist/
```

## Wydanie nowej wersji

1. Podbij `version` w `package.json`.
2. Dopisz na górze `CHANGELOG.md` sekcję `## [X.Y.Z] - RRRR-MM-DD` z listą zmian.
3. Commit, potem tag: `git tag vX.Y.Z && git push --tags`.

GitHub Actions zbuduje instalator i opublikuje go w publicznym repo
[`nimoCreator/mailowo-releases`](https://github.com/nimoCreator/mailowo-releases) z opisem z changelogu.
Zainstalowane Mailowo pobierze nową wersję samo i zaproponuje restart.

Wymaga sekretu `RELEASES_TOKEN` w tym repo: fine-grained token z uprawnieniem
**Contents: Read and write** tylko do `nimoCreator/mailowo-releases`.
