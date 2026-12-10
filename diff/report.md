pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 1.388 % | 0.675 % | 1.351 % | over, not gated |
| 32-GameShell-choose-hand.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 32-GameShell-choose-hand | 21.522 % | 11.971 % | 23.941 % | ok, not gated |
| 33-GameShell-profile-preview.dom | 15.640 % | 0.000 % | 0.050 % | FAIL |
| 33-GameShell-profile-preview | 46.027 % | 19.127 % | 38.254 % | over, not gated |
| 34-MyPlayerPopoverShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 34-MyPlayerPopoverShell | 0.000 % | 0.003 % | 0.500 % | ok, not gated |
| 35-OpponentPlayerPopoverShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 35-OpponentPlayerPopoverShell | 0.000 % | 0.000 % | 0.500 % | ok, not gated |
| 38-GamePlayerShell-mine.dom | 0.000 % | 0.152 % | 0.304 % | ok |
| 38-GamePlayerShell-mine | 18.533 % | 4.673 % | 9.346 % | over, not gated |
| 41-GamePlayerShell-opponent.dom | 0.000 % | 0.140 % | 0.281 % | ok |
| 41-GamePlayerShell-opponent | 0.239 % | 2.345 % | 4.691 % | ok, not gated |
| 42-GameShell-end-turn.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 42-GameShell-end-turn | 0.030 % | 0.027 % | 0.500 % | ok, not gated |
| 43-GameShell-turn-timer.dom | 0.000 % | 9.076 % | 18.151 % | ok |
| 43-GameShell-turn-timer | 0.042 % | 39.216 % | 78.431 % | ok, not gated |
| 44-GameShell-followup.dom | 0.000 % | 0.180 % | 0.360 % | ok |
| 44-GameShell-followup | 1.226 % | 1.736 % | 3.473 % | ok, not gated |
