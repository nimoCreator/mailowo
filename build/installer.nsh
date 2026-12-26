# Dodatki do instalatora NSIS (electron-builder dołącza ten plik sam, bo leży w buildResources).

# Do wersji 0.4.x instalator pozwalał wybrać instalację „dla wszystkich” (Program Files), a taka przy każdej
# aktualizacji pyta o zgodę administratora. Teraz Mailowo zawsze instaluje się dla bieżącego użytkownika,
# więc starą kopię trzeba raz odinstalować (ostatnie pytanie Windows o zgodę).
# Nowa kopia jest już wtedy na dysku: gdy użytkownik odmówi, Mailowo działa, a następna aktualizacja spróbuje znowu.
# Konta i ustawienia leżą w %APPDATA% i deinstalator ich nie rusza.
!macro customInstall
  ReadRegStr $R8 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $R8 != ""
  ${andIf} $R8 != $INSTDIR
  ${andIf} ${FileExists} "$R8\${UNINSTALL_FILENAME}"
    # Uruchamiany z Program Files, a nie z kopii w TEMP, żeby nie podnosić uprawnień plikowi, który każdy może podmienić.
    # _?= musi być ostatnie i bez cudzysłowu; dzięki niemu instalator czeka na koniec odinstalowania.
    ExecShellWait "runas" "$R8\${UNINSTALL_FILENAME}" "/S /KEEP_APP_DATA /allusers --updated _?=$R8"
    ClearErrors
  ${endIf}
!macroend
