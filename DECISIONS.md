# Decisions: why, not what

One entry per decision: date, change ID, the choice, the reason, and what would make us revisit it.
Entries before 13 Dec 2026 were reconstructed from comments and config in index.html and from the
ai-casual-game-builder playbook. The CR log itself lives in game-spec.md.

## Project
- **One route goes to the store**; the other two stop at an approved internal test build. *Why:* the point of
  three routes is to learn the differences, not to ship three games.
- **Web is the prototype route; Godot is a copy, not a design.** No separate hybrid route: a web-led design plus a
  Godot copy already is the hybrid. *Why:* the web self-test loop is fastest and works from a phone; porting
  logic and data takes minutes, and the UI is the real cost.
- **Web and Godot share one set of rules** (level format and rules logic). *Why:* a balance result on one route
  must hold on the other. *Revisit:* never, unless a route is dropped.
- **Level difficulty is defined by bots:** each level has a target random-tapper win rate, and the sensible-player
  bot must win at least 85% (fairness floor). *Why:* a number a program can check, not an opinion.

## Economy (CR-05), test builds only
- **Revive = +1 parking slot**, the stranded saucer parks in it. Max 2 per level. *Why:* bots took hard levels from
  ~48% to ~82% random-tapper wins with +1; a +2-slot revive gave ~95%, which is pay-to-win.
  *Revisit:* only with new bot evidence.
- **Revive prices 200 then 400 coins; first revive can be a rewarded ad instead.**
- **Coin reward per clear = 20 + 10 × level index** (remote config can change it).
- **Boosters:** +1 slot 100 coins · Sort 60 · Unpark 120. +1 slot is capped at 7 slots in normal play.
- **Shop:** pouch 500 coins $0.99 · sack 1,500 $2.99 · chest 4,000 $6.99 (best value) ·
  starter pack 1,000 + 2 boosters $1.99, one-time, from level 5 · No Ads $3.99.
- **Ads:** rewarded 5 s, 10 per day · interstitial from level 8, every 3rd win.
- **Nothing is ever charged in test builds**; ads are placeholder screens.
- **Bots answer difficulty; people answer price.** Price changes are settled by A/B tests, not by bot runs.

## Live ops (CR-06, CR-07)
- **One aggregated stats record per player**, plus live settings (remote config) for every economy number above.
- **One A/B experiment at a time**, stored inside the live settings. *Why:* small player base, so clean reads.
- **Off claude.ai the game runs normally and stats stay on the device.**

## Process (13 Dec 2026)
- **Every change gets a contract and a CR ID before work starts** (docs/CONTRACT.md). *Why:* "done" should be
  checked, not claimed.
- **Changes are sorted into lanes by how hard they are to undo:** green ships on passing checks; economy adds a
  fresh-context reviewer and Asaf's skim; closed (store, real money) is Asaf only.
