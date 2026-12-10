pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 0.069 % | 0.075 % | 0.500 % | ok |
| 17-ChangePortraitShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 17-ChangePortraitShell | 0.018 % | 0.020 % | 0.500 % | ok |
| 18-ChangeUsernameShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 18-ChangeUsernameShell | 0.092 % | 0.106 % | 0.500 % | ok |
| 19-ChangeUsernameShell-invalid.dom | 0.122 % | 0.086 % | 0.172 % | ok |
| 19-ChangeUsernameShell-invalid | 0.766 % | 0.824 % | 1.647 % | ok |
| 20-RedeemGiftCodeShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 20-RedeemGiftCodeShell | 0.126 % | 0.000 % | 0.500 % | ok |
| 21-RedeemGiftCodeShell-invalid.dom | 0.064 % | 0.073 % | 0.146 % | ok |
| 21-RedeemGiftCodeShell-invalid | 0.088 % | 0.131 % | 0.500 % | ok |
| 22-AccountInventoryResetShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 22-AccountInventoryResetShell | 0.000 % | 0.041 % | 0.500 % | ok |
| 23-AccountInventoryResetShell-invalid.dom | 0.062 % | 0.060 % | 0.121 % | ok |
| 23-AccountInventoryResetShell-invalid | 0.060 % | 0.252 % | 0.505 % | ok |
| 24-ChangeBattleMapShell.dom | 0.953 % | 0.000 % | 0.050 % | FAIL |
| 24-ChangeBattleMapShell | 1.178 % | 0.646 % | 1.293 % | ok |
