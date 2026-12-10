# PR #100 evidence: player panels on Lit (`<duelyst-game-player>`)

Stack: `docker compose -p pr100` on .env.dev (duelyst-ci), api 3100 / sp 8100 / game 8101.
PR head 15a94474, base a35ae15d. Everything muted (system, `--mute-audio`, volume 0).

- `tour/`: screen tour, 28/28 passed in 2.1 min (player 2 panel check included).
- `diff/`: `test/e2e/visual/run.mjs` report and strips (before | after | diff).
- `hand-pr/`, `hand-base/`: the same scripted hand check (`hand-check.mjs`, real mouse
  for hover/clicks, SDK actions for playing, moving, attacking, ending turns) on the PR
  build and on the base build served by the same stack. `hand-check.json` has the raw data.

## Main finding: general portraits are gone

`.general-portrait-image` style attribute, both panels:

- base a35ae15d: `background-image: url(resources/generals/general_portrait_image_hex_f1.png)`
- PR 15a94474: `background-image: url()`

The base build shows the Argeon portrait art in both panels (`hand-base/a-panels.png`,
`diff/36-*.dom.strip.png` left column); the PR shows only the HP badge. The shell's
`_portrait()` returns '' on the assumption that the old template helper resolved nothing;
it did resolve the portrait.
