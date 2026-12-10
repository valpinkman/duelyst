pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.142 % | 0.284 % | ok |
| 02-MainMenuItemView | 1.214 % | 1.341 % | 2.683 % | ok |
| 24-ChangeBattleMapShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 24-ChangeBattleMapShell | 0.023 % | 0.023 % | 0.500 % | ok |
