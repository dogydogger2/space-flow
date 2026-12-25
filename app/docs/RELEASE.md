# From this folder to the stores

`app.config.json` is the only file with names, ids and keys. `npm run check:release` lists what is still a placeholder.

## 1. Accounts (only the owner can do these)

| Account | Cost | Gives you |
|---|---|---|
| [Apple Developer Program](https://developer.apple.com/programs/enroll/) | $99 a year | Bundle id, App Store Connect, Apple app id number |
| [Google Play Console](https://play.google.com/console/signup) | $25 once | Package name. **New personal accounts must first run a closed test (at the time of writing 12 testers for 14 days); the rule is written for personal accounts, so an organization account should not need it, but Google's page does not say so outright.** |
| [AdMob](https://admob.google.com) | Free | App ids and ad unit ids. Also publish the European consent message: Privacy & messaging > European regulations |
| [AppsFlyer](https://www.appsflyer.com) | Growth plan with billing details: 12,000 free conversions in the first year, then $0.07 each (checked Dec 2026) | Dev key |
| [Firebase](https://console.firebase.google.com) | Free | `GoogleService-Info.plist` and `google-services.json` |
| [AppLovin](https://dash.applovin.com/signup) | Free, needs approval | MAX SDK key and ad unit ids. Can wait: the app runs on AdMob alone |

## 2. Fill in the values
1. In `app.config.json` replace every `TODO` and every id that starts with `ca-app-pub-3940256099942544` (Google's public test ids).
2. Put the two Firebase files over the placeholders: `ios/App/App/GoogleService-Info.plist`, `android/app/google-services.json`.
3. `npm run legal`, then publish the `legal/` folder (merging to `main` does it: GitHub Pages serves it).
4. `npm run check:release` until only the keystore line is left.

**Never click your own live ads.** Register your phone as a test device in AdMob first.

**Switching to AppLovin MAX later:** fill the `max...` values, connect AdMob as a network inside MAX, set `ads.provider` to `"max"`, release a new version. AppLovin's own ad campaigns with blended ROAS need this.

**app-ads.txt:** AdMob and AppLovin give you lines to publish at the root of the website named in the store listing (`https://your-domain/app-ads.txt`). A GitHub project page is not a root, so use your own domain or a repository named `dogydogger2.github.io`.

## 3. Android build
1. Make the upload key once, on your computer, and back it up: `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Either create `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias=upload`, `keyPassword`) and run `npm run android:bundle`, or add the repository secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` and run the **Store release** workflow.
3. Upload the `.aab` in Play Console > Testing > Internal testing. Purchases only work for builds installed from Play.

## 4. iPhone build
**A. Without a Mac setup:** add the secrets `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (App Store Connect > Users and Access > Integrations > App Store Connect API, role Admin), create the app in App Store Connect, run **Store release**. The build lands in TestFlight.

**B. On a Mac with Xcode 26 or later:** `npm ci && npm run sync && npx cap open ios`, choose your team under Signing & Capabilities, then Product > Archive > Distribute App.

GitHub runs a workflow by hand only after the workflow file is on the `main` branch.

## 5. Test before submitting
- [ ] Buy each product with a sandbox / license-test account; kill the app during one purchase and reopen it: the item must arrive once.
- [ ] Delete and reinstall, then Restore purchases: No Ads comes back.
- [ ] See one rewarded and one interstitial ad; interstitials start at level 8, every third win.
- [ ] `DEBUG=1 DEBUG_GEO=eea npm run sync` build: the European form shows, and Settings has "Privacy choices".
- [ ] AppsFlyer dashboard shows the test install, `level_5_complete`, and one `af_purchase` with revenue.
- [ ] Set the AppsFlyer SKAdNetwork conversion values (Conversion Studio), and connect the ad partners.

## Changing prices and ad frequency after launch
Edit `live-config.json` (served by GitHub Pages) and merge to `main`. Players get it at their next start, no new version needed. Out-of-range values are ignored. The same file runs one A/B test at a time: set `experiment.active` to `true`; the group shows up in Firebase as the user property `ab_<id>`. Real-money prices are changed in the stores.
