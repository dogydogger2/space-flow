# Store forms: answers to copy

Based on the SDKs in this build: Google AdMob, AppLovin MAX, AppsFlyer, Google Analytics for Firebase. If an SDK is added or removed, update this file, `legal/privacy.html` and `ios/App/App/PrivacyInfo.xcprivacy` together. **You sign these declarations, so read them once before submitting.**

## Apple: App Privacy (App Store Connect > App > App Privacy)

"Do you or your third-party partners collect data?" **Yes**. "Used to track you?" **Yes**.

| Data type | Linked to user | Tracking | Purposes |
|---|---|---|---|
| Device ID | Yes | Yes | Third-party advertising, Developer's advertising, Analytics |
| Product interaction | Yes | Yes | Third-party advertising, Developer's advertising, Analytics |
| Advertising data | Yes | Yes | Third-party advertising, Developer's advertising, Analytics |
| Purchase history | Yes | Yes | Developer's advertising, Analytics, App functionality |
| Coarse location (from the IP address) | Yes | Yes | Third-party advertising, Analytics |
| Crash data, Performance data | No | No | Third-party advertising (performance only), Analytics |

- **Privacy policy URL:** `urls.privacy` in app.config.json. **Privacy choices URL:** leave empty.
- **Export compliance:** already answered in the build (`ITSAppUsesNonExemptEncryption = NO`, standard HTTPS only).
- **Content rights:** no third-party content.
- **Age rating questions:** violence: none (saucers shoot colored cubes; if you prefer to be strict, "infrequent cartoon violence"). Gambling, contests, loot boxes, user content, chat, web access: none / no. **Advertising: yes. In-app purchases: yes.**
- **Kids Category:** no. It forbids this ad setup.
- **Review notes, paste this:**
  > The game needs no account. The App Tracking Transparency prompt appears at first launch, after the consent form where one is required (EEA, UK, Switzerland). In-app purchases are in Home > Shop; the Starter pack appears from level 5. "Restore purchases" is in Settings. Rewarded ads are optional.

## Google Play: Data safety (Play Console > Policy > App content > Data safety)

Collects or shares data: **Yes**. Encrypted in transit: **Yes**. Way to request deletion: **Yes, by email** (support page).

| Data type | Collected | Shared | Optional? | Purposes |
|---|---|---|---|---|
| Device or other IDs | Yes | Yes | Required | Advertising, Analytics, Fraud prevention |
| App interactions | Yes | Yes | Required | Advertising, Analytics |
| Purchase history | Yes | Yes | Required | Advertising, Analytics, App functionality |
| Approximate location | Yes | Yes | Required | Advertising, Analytics |
| Crash logs, Diagnostics | Yes | Yes | Required | Analytics, Advertising |

- **Advertising ID:** Yes; used for advertising or marketing, analytics, fraud prevention.
- **Contains ads:** Yes. **Target audience:** 13-15, 16-17, 18+. Do not tick under 13: that puts the app under the Families policy, which this ad setup does not meet.
- **Content rating questionnaire:** category Game. Violence: none, or cartoon only. Real gambling, simulated gambling: no. Digital purchases: yes. Users interact: no.
- **Government, financial, health, news app:** no to all.

## Products to create in both stores (exact ids)

| Id | Apple type | Google type | Price | Name | Description |
|---|---|---|---|---|---|
| `coins_pouch` | Consumable | One-time product | $0.99 | Coin pouch | 500 coins |
| `coins_sack` | Consumable | One-time product | $2.99 | Coin sack | 1,500 coins |
| `coins_chest` | Consumable | One-time product | $6.99 | Coin chest | 4,000 coins |
| `starter_pack` | Non-consumable | One-time product | $1.99 | Starter pack | 1,000 coins + 2 of each booster |
| `no_ads` | Non-consumable | One-time product | $3.99 | No Ads | Removes ads between levels |

Apple also wants one screenshot of the Shop per product. The first products are submitted **together with** the first app version.
