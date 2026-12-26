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
    # Uruchamiany z Program Files, a nie z własnej kopii w TEMP, żeby nie prosić o uprawnienia dla pliku, który każdy może podmienić.
    # Bez _?=: deinstalator zamyka wszystkie procesy ze swojego folderu, więc sam musi najpierw z niego wyjść (NSIS robi to za niego).
    # Przez to wraca od razu, a koniec odinstalowania poznajemy po zniknięciu wpisu w rejestrze (najwyżej 60 s).
    ClearErrors
    ExecShellWait "runas" "$R8\${UNINSTALL_FILENAME}" "/S /KEEP_APP_DATA /allusers --updated"
    ${ifNot} ${Errors}
      StrCpy $R7 0
      ${do}
        Sleep 500
        IntOp $R7 $R7 + 1
        ReadRegStr $R9 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
        ${if} $R9 == ""
          ${break}
        ${endIf}
      ${loopUntil} $R7 >= 120
    ${endIf}
    ClearErrors
  ${endIf}
!macroend
