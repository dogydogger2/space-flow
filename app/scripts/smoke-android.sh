#!/bin/bash
# Installs the app on the running emulator, wins level 1, watches Google's test ad, saves screenshots and logs to smoke/.
# Usage: smoke-android.sh [apk] [rounds]. A release build prints no game logs, so there only a crash or a missing app fails the run.
set -e
APK=${1:-android/app/build/outputs/apk/debug/app-debug.apk}; ROUNDS=${2:-1}; ID=$(node -p "require('./app.config.json').bundleId")
LOG=smoke/android-logcat.txt
mkdir -p smoke; adb install -r "$APK"; adb logcat -G 8M; adb logcat -c
shot() { adb exec-out screencap -p > "smoke/android-$ROUND-$1.png"; }
SIZE=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${SIZE%x*}; H=${SIZE#*x}
tap() { adb shell input tap $((W*$1/100)) $((H*$2/100)); }
alive() {
  adb shell pidof "$ID" >/dev/null && return
  adb logcat -b all -d > "$LOG"
  echo "APP IS NOT RUNNING (round $ROUND, after $1)"
  grep -nE "FATAL|AndroidRuntime|DEBUG  *:|lowmemorykiller|lmkd|am_kill|am_proc_died|am_crash|has died|RenderProcess|crash_dump|Fatal signal|chromium.*(crash|FATAL)|Killing" "$LOG" | cut -c1-260 | tail -90
  exit 1
}
sleep 60 # a fresh emulator first updates and restarts Google Play services, which closes apps that use it
for ROUND in $(seq "$ROUNDS"); do
  adb shell pm clear "$ID" >/dev/null; sleep 4 # clearing also closes the old task, which would take a fast relaunch with it
  adb shell monkey -p "$ID" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  sleep 25; alive start; shot 1-start
  tap 50 66; sleep 4
  for i in 1 2 3 4 5 6; do tap 24 66; sleep 2; tap 50 66; sleep 2; tap 76 66; sleep 2; done
  sleep 6; tap 15 58; sleep 8; shot 2-win; alive play
  # The win screen offers double coins for an ad: watch Google's test ad.
  tap 67 66; sleep 12; shot 3-ad; alive ad
  echo "Round $ROUND fine"
done
adb logcat -b all -d > "$LOG"
grep -E '\[platform\]' "$LOG" | cut -c1-400 | head -80 || true
[ -n "$1" ] || grep -q 'level_start' "$LOG" || { echo "Game did not start"; exit 1; }
