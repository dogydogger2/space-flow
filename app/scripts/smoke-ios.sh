#!/bin/bash
# Installs the simulator build, starts it, saves screenshots and logs to smoke/.
set -e
APP=build/ios/Build/Products/Debug-iphonesimulator/App.app; ID=$(node -p "require('./app.config.json').bundleId")
mkdir -p smoke
DEV=$(xcrun simctl list devices available | grep -E 'iPhone 1[67]' | head -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b >/dev/null
xcrun simctl install "$DEV" "$APP"
xcrun simctl launch --console-pty "$DEV" "$ID" > smoke/ios-console.txt 2>&1 &
# A cold simulator can take minutes to open its first app.
for i in $(seq 60); do grep -q level_start smoke/ios-console.txt && break; sleep 3; done
sleep 10; xcrun simctl io "$DEV" screenshot smoke/ios-1-start.png
sleep 15; xcrun simctl io "$DEV" screenshot smoke/ios-2-later.png
xcrun simctl spawn "$DEV" launchctl list | grep -q "$ID" || {
  echo "APP IS NOT RUNNING"; tail -60 smoke/ios-console.txt
  xcrun simctl spawn "$DEV" log show --last 3m --style compact --predicate 'process == "App"' | grep -iE 'exception|terminat|fatal|error' | head -40 || true
  sleep 10; for f in $(ls -t ~/Library/Logs/DiagnosticReports/App*.ips 2>/dev/null | head -1); do cp "$f" smoke/ios-crash.txt; python3 scripts/crash-summary.py "$f"; done
  exit 1; }
grep -E 'platform\]|UaAds|error' smoke/ios-console.txt | head -60
