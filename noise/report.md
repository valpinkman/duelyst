pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 1.816 % | 1.820 % | 3.640 % | ok, not gated |
| 03-NotificationsShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 03-NotificationsShell | 1.553 % | 1.490 % | 2.980 % | ok, not gated |
| 32-MyPlayerPopoverShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 32-MyPlayerPopoverShell | 0.001 % | 0.001 % | 0.500 % | ok |
| 33-OpponentPlayerPopoverShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 33-OpponentPlayerPopoverShell | 0.000 % | 0.000 % | 0.500 % | ok |
| 34-MyPlayerPopoverShell-text-emote.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 34-MyPlayerPopoverShell-text-emote | 0.030 % | 1.512 % | 3.024 % | ok |
| 35-MyPlayerPopoverShell-art-emote.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 35-MyPlayerPopoverShell-art-emote | 2.800 % | 0.015 % | 0.500 % | FAIL |
| 36-GamePlayerShell-mine.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 36-GamePlayerShell-mine | 0.034 % | 0.036 % | 0.500 % | ok |
| 37-GamePlayerShell-mine-deck.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 37-GamePlayerShell-mine-deck | 0.568 % | 0.674 % | 1.347 % | ok |
| 38-GamePlayerShell-mine-hover.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 38-GamePlayerShell-mine-hover | 1.560 % | 0.030 % | 0.500 % | FAIL |
| 39-GamePlayerShell-opponent.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 39-GamePlayerShell-opponent | 0.689 % | 0.417 % | 0.833 % | ok |
