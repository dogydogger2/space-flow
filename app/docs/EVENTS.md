# Saucer Loop (was Space Flow): analytics events (settled 2026-12-25, v1)

Names are frozen. New events may be added; existing names will not change.
Code: `www/platform/analytics.js` is the only place that sends events.

**Where events go**
- **AppsFlyer (attribution)**: the single source for campaign optimization. It forwards to Meta, Google Ads, Apple Ads and AppLovin through its partner screens, so no separate Meta or Google Ads SDK is in the app.
- **Firebase Analytics (GA4)**: product analytics, and a second Google Ads event source once the Firebase project is linked.
- App id: `com.saucerloop.puzzle` (iOS bundle id and Android package; one config value).

## 1. Events to optimize campaigns on

| Event (AppsFlyer name) | Firebase name | Fires | Parameters | Use |
|---|---|---|---|---|
| *(install)* | `first_open` | automatic | | Install campaigns |
| `af_tutorial_completion` | `tutorial_complete` | once, first win of level 1 | `af_success` | Sanity check only: too easy to optimize on |
| `level_5_complete` | `level_5_complete` | once per install | `af_level` | Early signal, high volume |
| **`level_10_complete`** | `level_10_complete` | once | `af_level` | **Default engagement goal** (interstitials start at level 8, so these users have value) |
| `level_20_complete` | `level_20_complete` | once | `af_level` | Quality |
| `level_30_complete` | `level_30_complete` | once | `af_level` | Quality, low volume |
| **`af_purchase`** | `purchase` | each completed store purchase (the store confirms it on the device; there is no server check) | `af_revenue`, `af_currency`, `af_content_id`, `af_order_id`, `af_quantity` | **Purchase and ROAS goal** |
| `first_purchase` | `first_purchase` | once, with the first purchase | `af_content_id` only, no revenue (avoids double counting) | Payer goal |
| `af_ad_revenue` (ad-revenue API) | `ad_impression` | each paid ad impression, from AdMob (default) or MAX | network, format, `value`, `currency` (USD) | Ad ROAS inside AppsFlyer and Firebase. Sending it on to Meta or Google needs AppsFlyer's paid ROI360 add-on; use `ads_watched_*` until then |
| `ads_watched_5` | `ads_watched_5` | once, 5th ad seen (any type) | | Ad-value proxy when purchases are rare |
| `ads_watched_20` | `ads_watched_20` | once | | Ad-value proxy, deeper |
| `retained_d1` / `retained_d3` / `retained_d7` | same | once, first open on calendar day 1 / 3 / 7 after install | | Retention goal |

**Suggested ladder:** installs, then `level_10_complete` (about 50 a week per ad set or campaign), then `af_purchase` or ROAS.

## 2. Product analytics only (Firebase, not sent to AppsFlyer)

| Event | Fires | Parameters |
|---|---|---|
| `level_start` | every attempt | `level`, `attempt` |
| `level_end` | every win or final loss | `level`, `success` (1/0), `seconds`, `revives` |
| `revive_offer` / `revive_used` | loss offer shown / accepted | `level`, `via` (`coins`,`ad`) |
| `booster_used` | booster applied | `level`, `booster`, `via` (`own`,`coins`,`ad`) |
| `shop_open` | shop shown | `source` |
| `purchase_start` / `purchase_failed` | buy tapped / not completed | `product_id`, `reason` |
| `rewarded_complete` / `interstitial_shown` | ad finished / shown | `placement` |

Placements: `x2_coins`, `revive`, `booster`, `level_break`.

## 3. Products (same ids on both stores)

| Product id | Type | Base price |
|---|---|---|
| `coins_pouch` | consumable | $0.99 |
| `coins_sack` | consumable | $2.99 |
| `coins_chest` | consumable | $6.99 |
| `starter_pack` | one-time | $1.99 |
| `no_ads` | one-time | $3.99 |

## 4. Consent rule
Nothing is sent to AppsFlyer before the consent flow ends (Google consent form in the EEA/UK, then Apple's tracking prompt on iOS). iOS users who refuse Apple's prompt are still counted through SKAdNetwork / AdAttributionKit. **EEA/UK users who refuse the Google form send nothing at all**, so installs there will be under-reported.

## 5. AppLovin
The build ships with ads from Google AdMob alone. To earn through AppLovin MAX, set the ads provider to `max` in `app.config.json` and fill the MAX key and ad unit ids. Buying users on AppLovin does not depend on this switch.
