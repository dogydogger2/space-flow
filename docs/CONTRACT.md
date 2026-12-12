# Change contract

Write one before any work. Paste it at the top of the chat, and put the ID in the code comment and the commit message.

## Template

```
CHANGE       CR-NN  <short name>
Goal:        <the outcome, in player or business terms>
Constraints: <what must not change>
Lane:        green | economy | closed        (see below)
Routes:      web | godot | hybrid            (all routes that share the rule)
Done when:
  - <checkable line, e.g. a bot number, a parity result, a link that opens>
  - node tools/bot_baseline.js exits 0
  - STATE.md updated (and DECISIONS.md if a choice was made)
If blocked:  stop, write what you tried in STATE.md, do not guess
```

## Lanes: priced by how hard a mistake is to undo

| Lane | What's in it | Gate |
|---|---|---|
| **green** | Level layout inside its target band, UI, copy, menus, bots and tests | Done-when lines + bot check pass, then it ships |
| **economy** | Prices, booster power, revive rules, coin rewards, ad frequency and placement, difficulty curve, shared rule logic | Same as green, plus a fresh-context review that tries to reject it, plus Asaf's skim |
| **closed** | Store submission, real payment or ads SDK keys, anything that charges money or collects player data | Asaf does it himself; the agent only prepares |

## Rules for the "done when" lines
- Each line must be checkable by running something or opening something. "Works well" is not a line.
- Write the check first. If it already passes before the change, it proves nothing.
- A failed check goes back to the one route that failed, with expected vs. what was seen. Max 3 attempts, then stop and escalate.

## Example (for illustration, not a planned change)

```
CHANGE       CR-08  Later first interstitial
Goal:        protect early retention: first interstitial after the player is hooked
Constraints: rewarded ads, the daily cap and prices unchanged; no level files touched
Lane:        economy
Routes:      web (Godot has no ads yet)
Done when:
  - ADS.interstitial.fromLevel moves from 8 to 12, remote config default matches
  - live settings editor shows 12, and a test playthrough shows no interstitial before level 12
  - node tools/bot_baseline.js exits 0
  - DECISIONS.md: why 12, and what metric would make us revisit
If blocked:  stop, write what you tried in STATE.md, do not guess
```

## Reviewer prompt (economy lane only, run in a fresh chat)

```
You did NOT write this change. Your job is to find reasons to REJECT it.
Inputs: the contract, the diff, the bot check output.
1. Does every "done when" line have evidence? Quote it. No evidence = reject.
2. Does any lever lift a hard level above ~90% random-tapper wins? (pay-to-win)
3. Was any check, target or test weakened to get a pass?
4. Name one player who would feel cheated by this, and why.
Reply with exactly one of:
REJECT: <failing item + evidence>
ACCEPT: <one line per item, each with its evidence>
```
