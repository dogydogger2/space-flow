# State: where each route stands

Update at the end of every session. Keep each route under ~15 lines. A new session reads this before anything else.

## Web route (this repo)
- Build:       v0.9 (29 Nov 2026). Last change: CR-07 A/B testing of live settings
- Changes in:  CR-03 boosters + menus · CR-05 revive, test shop, ads, ledger · CR-06 stats + live settings · CR-07 A/B tests
- This copy:   device-only. Live ops and A/B run with shared data only in the claude.ai artifact version
- Bot check (13 Dec 2026, 60 games/level, fixed deals): 30 levels · 0 off-target · 0 unfair
  - Hardest for the random tapper: Planet core 0.33, Black hole 0.40, Cyclops alien 0.42
  - Sensible-player bot wins 100% on every level
- Open questions:
  - Is a 200-coin first revive right against how fast coins are earned (20 + 10 per level)?
  - Is the first interstitial at level 8 too early?
- Gaps:        the source (code/web/, game-spec.md) lives in the "game lab: experiment" project, not
               here, so a session outside that project can only edit the built file. Push the source here.
- Next:        move code/web/, code/godot/ and game-spec.md into this repo

## Godot route
- Status:      source in the "game lab: experiment" project (code/godot/), not here. Fill in from there
- Role:        a copy of the web route, not a design lead; shares the rules (rules.gd, CR-03)

## Hybrid route
- Dropped as a separate route: a web-led design plus a Godot copy already is the hybrid (see DECISIONS.md)

## Store route
- Only one route goes public. Not yet chosen in writing: Godot is the candidate if the store build needs a native engine.
