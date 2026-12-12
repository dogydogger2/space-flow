# Space Flow: map for agents (keep under 40 lines)

Read this first, then open only what the task needs. No contract, no work: see docs/CONTRACT.md.

## Where things live
- Game build:   index.html (one file: levels, rules, bots, UI, monetization, live ops)
  - Levels:     `window.SF_LEVELS` at the top (format note right below it)
  - Rules:      the `PF` module ("Pixel Flow-style core rules"). Pure logic, also runs in Node
  - Boosters:   section "boosters (CR-03"   · Revive: "revive (CR-05"   · Shop/ads/econ: `SHOP`, `ADS`, `ECON`, `BOOSTERS`
  - Bots:       section "bots: automatic playtesters": `simulate`, `difficultyLabel`, `tune`
  - Live ops:   "CR-06" (stats + remote config) · "CR-07" (A/B tests, one at a time)
- Bot check:    tools/bot_baseline.js (node tools/bot_baseline.js), reads index.html directly
- State:        STATE.md (where each route stands) · Decisions: DECISIONS.md (why, not what)
- NOT in this repo (yet): build.py, levels.json, bot_test.js, Godot rules.gd and the Godot/hybrid
  routes. The full version with live ops runs as a claude.ai artifact; this repo is the device-only copy.

## Change IDs
- Format CR-NN, next free: CR-08. Every change gets one, in the contract, the code comment and the commit.

## Hard rules (each traces to a real decision)
- Never change a rule in one route only: web and Godot share the same rules (CR-03).
- A revive adds at most +1 slot: +2 tested as pay-to-win (DECISIONS.md, CR-05).
- Test builds never charge real money; ads are placeholders.
- Reference material: from "pf game local" use only the screen recordings, nothing else.
- Never edit a level's target or a check to make a result pass.
- If blocked: stop, write what you tried in STATE.md, don't guess.

## Definition of done
- Every "done when" line in the contract has evidence pasted in the reply.
- node tools/bot_baseline.js exits 0 (0 off-target, 0 unfair), and its output is pasted.
- STATE.md updated; a new decision goes in DECISIONS.md with the reason.
