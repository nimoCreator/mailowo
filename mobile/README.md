# Mailowo na Androida

Kotlin + Jetpack Compose. Każde konto to osobny profil WebView, tak jak osobna sesja w wersji na Windows.

- Lista kont przychodzi z tego samego prywatnego Gista co synchronizacja na komputerze. Telefon tylko go czyta.
- Gmail sprawdza się przez kanał Atom zalogowanej sesji, pozostałe skrzynki przez stronę wczytaną w tle.
- Tło: WorkManager co 15 minut (minimum Androida).
- Reguły liczenia nowych wiadomości i synchronizacji są w `Logic.kt` i mają testy jednostkowe.

```bash
./gradlew testDebugUnitTest      # testy
./gradlew assembleRelease        # APK w app/build/outputs/apk/release
bash emulator-test.sh            # testy i zrzuty ekranu na podłączonym telefonie lub emulatorze
```

## Wydanie nowej wersji

1. Podbij `versionCode` i `versionName` w `app/build.gradle.kts`, dopisz sekcję w `CHANGELOG.md`.
2. Po scaleniu do `main` uruchom workflow **Mobile release**.

Telefon sprawdza publiczne `nimoCreator/mailowo-releases` (tagi `android-vX.Y.Z`) i sam proponuje aktualizację.
Android przyjmie ją tylko z tym samym podpisem. Klucz jest poza repozytorium: w sekrecie `MOBILE_SIGNING`
(`hasło:plik-w-base64`), a lokalnie w zmiennych `MAILOWO_KEYSTORE` i `MAILOWO_KEYSTORE_PASSWORD`.
