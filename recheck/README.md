# Recheck of the portrait fix (27407a39)

Same stack rules (pr100, .env.dev, muted). Base a35ae15d served by the same stack via a compose volume override.

- Screen tour on 27407a39: 28/28 passed in 2.0 min (`tour/`).
- `.general-portrait-image` style, practice game, seat player 1, my turn, both builds:
  - mine and opponent, PR and base: `background-image: url(resources/generals/general_portrait_image_hex_f1.png)` (identical).
- Pixel compare, PR vs base (pixelmatch threshold 0.1, canvas hidden):
  - my portrait crop 178x171: 0.348 % (`diff-crop-mine.png`)
  - opponent portrait crop 182x171: 0.315 % (`diff-crop-opp.png`)
  - whole frame without canvas: 0.022 % (`diff-panels-nocanvas.png`)
  The differing pixels are scattered single-pixel anti-aliasing on the art edges.
- `{base,pr}-panels.png` with canvas, `{base,pr}-panels-nocanvas.png` without.
- `hand/`: hand check on 27407a39; (a) and (b) pass, no console errors.
