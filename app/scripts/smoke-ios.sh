#!/bin/bash
# Installs the simulator build, starts it, saves screenshots and logs to smoke/.
set -e
APP=build/ios/Build/Products/Debug-iphonesimulator/App.app; ID=$(node -p "require('./app.config.json').bundleId")
mkdir -p smoke
DEV=$(xcrun simctl list devices available | grep -E 'iPhone 1[67]' | head -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b >/dev/null
xcrun simctl install "$DEV" "$APP"
xcrun simctl launch --console-pty "$DEV" "$ID" > smoke/ios-console.txt 2>&1 &
sleep 30; xcrun simctl io "$DEV" screenshot smoke/ios-1-start.png
sleep 15; xcrun simctl io "$DEV" screenshot smoke/ios-2-later.png
xcrun simctl spawn "$DEV" launchctl list | grep -q "$ID" || { echo "APP IS NOT RUNNING"; tail -60 smoke/ios-console.txt; exit 1; }
grep -E 'platform\]|UaAds|error' smoke/ios-console.txt | head -60
