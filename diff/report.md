pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.527 % | 0.527 % | 1.055 % | ok |
| 02-MainMenuItemView | 0.552 % | 1.708 % | 3.415 % | ok |
| 03-NotificationsShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 03-NotificationsShell | 0.211 % | 0.593 % | 1.186 % | ok |
| 09-BuddiesShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 09-BuddiesShell | 0.202 % | 0.061 % | 0.500 % | ok |
