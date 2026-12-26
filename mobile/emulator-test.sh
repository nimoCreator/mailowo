#!/usr/bin/env bash
# Testy na emulatorze; zrzuty ekranu i log trafiają do shots/.
./gradlew connectedDebugAndroidTest
code=$?
mkdir -p shots
adb pull /data/local/tmp/. shots/
adb logcat -d > shots/logcat.txt
exit $code
