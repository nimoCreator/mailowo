# Sprawdza na Windowsie, że nowy instalator aktualizuje 0.4.5 bez klikania i przenosi kopię z Program Files.
# Uruchamia prawdziwe instalatory, więc tylko w CI.
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Ten test instaluje i usuwa Mailowo. Uruchamiaj go tylko w CI.' }

$old = Join-Path $env:RUNNER_TEMP 'Mailowo-Setup-0.4.5.exe'
Invoke-WebRequest 'https://github.com/nimoCreator/mailowo-releases/releases/download/v0.4.5/Mailowo-Setup-0.4.5.exe' -OutFile $old
$new = (Get-ChildItem dist/Mailowo-Setup-*.exe | Select-Object -First 1).FullName

$machineDir = "$env:ProgramFiles\Mailowo"
$userRoot = "$env:LOCALAPPDATA\Programs"
$marker = "$env:APPDATA\Mailowo\test-marker.txt"
$claudeCfg = "$env:APPDATA\Claude\claude_desktop_config.json"

function Check($ok, $what) {
  if (-not $ok) { throw "BŁĄD: $what" }
  Write-Host "OK: $what"
}

function Run($exe, $arguments) {
  Write-Host "> $(Split-Path $exe -Leaf) $arguments"
  $p = Start-Process $exe -ArgumentList $arguments -PassThru
  # Okno czekające na kliknięcie skończy się tutaj przekroczeniem czasu.
  if (-not $p.WaitForExit(180000)) { $p.Kill(); throw "BŁĄD: instalator czeka na użytkownika ($arguments)" }
  Check ($p.ExitCode -eq 0) "kod wyjścia 0 ($($p.ExitCode))"
}

function Installs($hive) {
  @(Get-ItemProperty "${hive}:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
    Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like 'Mailowo*' })
}

function UserExe {
  (Get-ChildItem $userRoot -Filter Mailowo.exe -Recurse -Depth 1 -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
}

function WaitForApp($exe) {
  foreach ($i in 1..30) {
    if (Get-Process Mailowo -ErrorAction SilentlyContinue | Where-Object Path -eq $exe) { return $true }
    Start-Sleep 1
  }
  return $false
}

Write-Host '--- 1. 0.4.5 w Program Files -> nowa wersja'
Run $old '/S /allusers'
Check (Test-Path "$machineDir\Mailowo.exe") '0.4.5 jest w Program Files'
New-Item -ItemType Directory -Force (Split-Path $marker), (Split-Path $claudeCfg) | Out-Null
Set-Content $marker 'dane'
@{ mcpServers = @{
    mailowo = @{ command = "$machineDir\Mailowo.exe"; args = @("$machineDir\resources\mcp-bridge.cjs", 'x'); env = @{ ELECTRON_RUN_AS_NODE = '1' } }
    inny = @{ command = 'inny.exe' }
  } } | ConvertTo-Json -Depth 5 | Set-Content $claudeCfg
# Most MCP uruchomiony przez Claude trzyma otwarte pliki starej kopii.
$env:ELECTRON_RUN_AS_NODE = '1'
$bridge = Start-Process "$machineDir\Mailowo.exe" -ArgumentList '-e', '"setInterval(()=>{},1000)"' -PassThru
Remove-Item Env:ELECTRON_RUN_AS_NODE
Start-Sleep 2
Check (-not $bridge.HasExited) 'proces mostu działa'

# Dokładnie te argumenty podaje aktualizator z 0.4.5 po „Uruchom ponownie”.
Run $new '--updated --force-run'
$exe = UserExe
Check $exe "nowa wersja jest u użytkownika ($exe)"
Check (-not (Test-Path "$machineDir\Mailowo.exe")) 'stara kopia zniknęła z Program Files'
Check ((Installs 'HKLM').Count -eq 0) 'brak wpisu instalacji dla wszystkich'
Check ((Installs 'HKCU').Count -eq 1) 'jeden wpis instalacji użytkownika'
Check (-not (Test-Path "$env:PUBLIC\Desktop\Mailowo.lnk")) 'brak starego skrótu na wspólnym pulpicie'
Check (Test-Path "$([Environment]::GetFolderPath('Desktop'))\Mailowo.lnk") 'nowy skrót na pulpicie'
Check (Test-Path "$([Environment]::GetFolderPath('Programs'))\Mailowo.lnk") 'nowy skrót w menu Start'
Check (Test-Path $marker) 'dane użytkownika zostały'
Check (WaitForApp $exe) 'Mailowo samo się uruchomiło'
Start-Sleep 5
$cfg = Get-Content $claudeCfg -Raw | ConvertFrom-Json
Check ($cfg.mcpServers.mailowo.command -eq $exe) 'wpis w Claude Desktop wskazuje nową ścieżkę'
Check ($cfg.mcpServers.mailowo.args[0] -eq (Join-Path (Split-Path $exe) 'resources\mcp-bridge.cjs')) 'most wskazuje nową ścieżkę'
Check ($cfg.mcpServers.mailowo.env.ELECTRON_RUN_AS_NODE -eq '1' -and $cfg.mcpServers.inny.command -eq 'inny.exe') 'reszta konfiguracji Claude bez zmian'

Write-Host '--- 2. Kolejna aktualizacja, z działającą aplikacją'
Run $new '--updated --force-run'
Check ((UserExe) -eq $exe) 'ta sama ścieżka'
Check ((Installs 'HKCU').Count -eq 1 -and (Installs 'HKLM').Count -eq 0) 'nadal jedna instalacja'
Check (WaitForApp $exe) 'Mailowo znowu działa'

Write-Host '--- 3. 0.4.5 u użytkownika, w wybranym folderze -> nowa wersja'
Get-Process Mailowo -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
$un = (Installs 'HKCU')[0].QuietUninstallString
cmd /c $un
foreach ($i in 1..60) { if ((Installs 'HKCU').Count -eq 0) { break }; Start-Sleep 1 }
Check ((Installs 'HKCU').Count -eq 0) 'odinstalowane'
Check (Test-Path $marker) 'odinstalowanie zostawia dane'
$custom = "$env:RUNNER_TEMP\wybrany\Mailowo"
Run $old "/S /currentuser /D=$custom"
Check (Test-Path "$custom\Mailowo.exe") '0.4.5 jest w wybranym folderze'
Run $new '--updated --force-run'
Check ((Get-Item "$custom\Mailowo.exe").VersionInfo.ProductVersion -notlike '0.4.5*') 'zaktualizowane w tym samym folderze'
Check ((Installs 'HKCU').Count -eq 1) 'jeden wpis instalacji'
Check (WaitForApp "$custom\Mailowo.exe") 'Mailowo działa'
Get-Process Mailowo -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host 'Wszystko OK'
