#!/bin/bash
# Installs the app on the running emulator, plays a little, saves screenshots and logs to smoke/.
# Usage: smoke-android.sh [apk]. A release build prints no game logs, so there only a crash or a missing app fails the run.
set -e
APK=${1:-android/app/build/outputs/apk/debug/app-debug.apk}; ID=$(node -p "require('./app.config.json').bundleId")
mkdir -p smoke; adb install -r "$APK"; adb logcat -c
shot() { adb exec-out screencap -p > "smoke/$1.png"; }
SIZE=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${SIZE%x*}; H=${SIZE#*x}
tap() { adb shell input tap $((W*$1/100)) $((H*$2/100)); }
adb shell monkey -p "$ID" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 25; shot android-1-start
tap 50 66; sleep 4; shot android-2-launch
for i in 1 2 3 4 5 6 7 8; do tap 24 66; sleep 2; tap 50 66; sleep 2; tap 76 66; sleep 2; done; shot android-3-play
sleep 6; tap 15 58; sleep 8; shot android-4-end
# The win screen offers double coins for an ad: watch Google's test ad.
tap 67 66; sleep 12; shot android-5-ad
adb logcat -d > smoke/android-logcat.txt
adb shell pidof "$ID" || { echo "APP IS NOT RUNNING"; grep -A30 'FATAL EXCEPTION' smoke/android-logcat.txt | head -60; exit 1; }
grep -E '\[platform\]' smoke/android-logcat.txt | cut -c1-400 | head -80 || true
grep -iE ' (Ads|GMA|UaAds) ' smoke/android-logcat.txt | cut -c1-240 | tail -30 || true
[ -n "$1" ] || grep -q 'level_start' smoke/android-logcat.txt || { echo "Game did not start"; exit 1; }
