#!/usr/bin/env bash
# Testy na emulatorze; zrzuty ekranu i log trafiają do shots/.
set -u
mkdir -p shots
./gradlew connectedDebugAndroidTest
code=$?
adb pull /data/local/tmp/. shots/

# Aplikacja instaluje nowszą wersję samej siebie.
./gradlew assembleDebug assembleDebugAndroidTest -q || code=1
adb install -r app/build/outputs/apk/debug/app-debug.apk || code=1
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk || code=1
./gradlew assembleDebug -PtestVersionCode=9999 -q || code=1
adb push app/build/outputs/apk/debug/app-debug.apk /data/local/tmp/update.apk
adb shell chmod 644 /data/local/tmp/update.apk
adb shell appops set pl.nimo.mailowo REQUEST_INSTALL_PACKAGES allow
adb shell am instrument -w -e class pl.nimo.mailowo.AppTest#selfUpdate -e updateApk /data/local/tmp/update.apk \
  pl.nimo.mailowo.test/androidx.test.runner.AndroidJUnitRunner
if adb shell dumpsys package pl.nimo.mailowo | grep -q versionCode=9999; then
  echo "Aktualizacja: OK"
else
  echo "::error::Aplikacja nie zaktualizowała samej siebie"
  code=1
fi
adb logcat -d > shots/logcat.txt
exit $code
