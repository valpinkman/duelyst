# Evidence: PR #106 real-stack test (issue #105, spirit orbs modal on Lit)

Branch `mr/105-orbs-modal-lit` @ 377a401f vs base `marionette-removal` @ 87241dab.
Own compose project `pr106` (api 3106 / sp 8106 / game 8107), duelyst-ci env (.env.dev), fresh DB + migrations, no worker, audio muted, throwaway account `vismxhee3cj`.

## Screen tour
36 screens, 1 passed, 2.3 min (incl. ShopSpiritOrbsCollectionShell, ShopSpiritOrbsModalShell).

## Visual diff (`diff/`)
| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.059 % | 0.029 % | 0.059 % | ok |
| 02-MainMenuItemView | 2.419 % | 1.785 % | 3.571 % | ok, not gated |
| 36-ShopLayout.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 36-ShopLayout | 0.000 % | 0.000 % | 0.500 % | ok |
| 38-BoosterPackCollectionLayout.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 38-BoosterPackCollectionLayout | 0.186 % | 0.264 % | 0.528 % | ok |
| 39-ShopSpiritOrbsModalShell.dom | 0.134 % | 0.000 % | 0.050 % | FAIL |
| 39-ShopSpiritOrbsModalShell | 0.189 % | 0.000 % | 0.500 % | ok |
| 40-ShopSpiritOrbsModalShell-tab.dom | 0.133 % | 0.000 % | 0.050 % | FAIL |
| 40-ShopSpiritOrbsModalShell-tab | 0.191 % | 0.000 % | 0.500 % | ok |
| 41-ShopSpiritOrbsModalShell-promo.dom | 0.133 % | 0.000 % | 0.050 % | FAIL |
| 41-ShopSpiritOrbsModalShell-promo | 0.192 % | 0.000 % | 0.500 % | ok |

All three FAILs are the modal footer only (`footer-crop/f-before.png` vs `f-after.png`): on the PR the orb count,
"Spirit Orbs", the diamond count and "DIAMONDS" render inside `<i class="fa …">`, in FontAwesome (serif fallback),
and "0 DIAMONDS" collapses onto its icon. Cause: the old template's `<i class="fa …" />` went through jQuery 2.1.4
`.html()`, whose `rxhtmlTag` prefilter expands it to an empty `<i></i>`, so on the base build the text sat beside the
icon in Open Sans (computed font of `.spirit-orb-count`: base `"Open Sans"`, PR `FontAwesome`). The component kept the
raw-browser-parse shape instead.

`footer-fix.diff` (local probe, not pushed) closes both `<i>` empty; with it the three modal rows drop to
0.001 % `.dom` / ≤0.003 % whole (`probe-diff/`). Two unit tests in `test/unit/client/shop/spirit-orbs.test.ts` encode the
old assumption (the fixture parses the old template with innerHTML rather than jQuery) and fail with the fix.

## Hand check (`hand/before`, `hand/after`, `hand-check.json` in each)
Same account on both builds, Playwright headless, muted. a–h pass on both builds:
a booster buy → modal, footer gold/orbs/diamonds · b every tab active + own body + "View all cards in <set> Set" ·
c 1 Core orb for gold: −50 gold, footer orbs +1 live · d confirm → cancel: no change, no error ·
e link-out → `https://cards.duelyst.com/core-set#lyonar` (window.open stubbed) · f set promo → wartech tab
(promo button hidden on this account, handler called directly on both builds) · g shop spirit orbs: tabs switch, blue hint left of first product after the delay · h close button closes.
Console errors: one `net::ERR_NAME_NOT_RESOLVED` during the purchase, on both builds (pre-existing).
