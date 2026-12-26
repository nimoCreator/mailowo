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

Aktualizacje instalują się na poprzednią wersję tylko wtedy, gdy APK ma ten sam podpis. Klucz jest poza
repozytorium; wskazują go zmienne `MAILOWO_KEYSTORE` i `MAILOWO_KEYSTORE_PASSWORD`. Przy każdym wydaniu
podbij `versionCode` i `versionName` w `app/build.gradle.kts`.
