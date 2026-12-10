pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 0.072 % | 1.520 % | 3.040 % | ok |
| 32-MyPlayerPopoverShell.dom | 0.134 % | 0.140 % | 0.279 % | ok |
| 32-MyPlayerPopoverShell | 0.511 % | 0.376 % | 0.751 % | ok |
| 33-OpponentPlayerPopoverShell.dom | 5.296 % | 5.428 % | 10.856 % | ok |
| 33-OpponentPlayerPopoverShell | 7.635 % | 7.657 % | 15.313 % | ok |
| 36-GamePlayerShell-mine.dom | 25.892 % | 39.474 % | 78.949 % | ok |
| 36-GamePlayerShell-mine | 92.714 % | 91.091 % | 182.183 % | ok |
| 37-GamePlayerShell-mine-deck.dom | 0.926 % | 0.000 % | 0.050 % | FAIL |
| 37-GamePlayerShell-mine-deck | 17.368 % | 2.168 % | 4.337 % | FAIL |
| 38-GamePlayerShell-mine-hover.dom | 28.533 % | 44.865 % | 89.731 % | ok |
| 38-GamePlayerShell-mine-hover | 92.557 % | 92.876 % | 185.752 % | ok |
| 39-GamePlayerShell-opponent.dom | 25.942 % | 40.213 % | 80.427 % | ok |
| 39-GamePlayerShell-opponent | 94.129 % | 90.017 % | 180.034 % | ok |
