pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 2.333 % | 0.072 % | 0.500 % | FAIL |
| 26-MyPlayerPopoverShell.dom | 0.000 % | 0.138 % | 0.276 % | ok |
| 26-MyPlayerPopoverShell | 0.215 % | 0.459 % | 0.917 % | ok |
| 27-OpponentPlayerPopoverShell.dom | 0.199 % | 5.406 % | 10.812 % | ok |
| 27-OpponentPlayerPopoverShell | 5.384 % | 7.370 % | 14.740 % | ok |
| 28-MyPlayerPopoverShell-text-emote.dom | 0.000 % | 3.963 % | 7.926 % | ok |
| 28-MyPlayerPopoverShell-text-emote | 6.019 % | 8.253 % | 16.507 % | ok |
| 29-MyPlayerPopoverShell-art-emote.dom | 0.000 % | 5.104 % | 10.209 % | ok |
| 29-MyPlayerPopoverShell-art-emote | 8.280 % | 12.288 % | 24.577 % | ok |
