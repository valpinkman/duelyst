pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 02-MainMenuItemView | 0.070 % | 2.080 % | 4.160 % | ok |
| 10-ErrorDialogShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 10-ErrorDialogShell | 0.000 % | 0.000 % | 0.500 % | ok |
| 11-ErrorDialogShell-title-background.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 11-ErrorDialogShell-title-background | 0.000 % | 0.000 % | 0.500 % | ok |
| 12-ActivityDialogShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 12-ActivityDialogShell | 0.416 % | 0.197 % | 0.500 % | ok |
| 13-ActivityDialogShell-cancel.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 13-ActivityDialogShell-cancel | 0.505 % | 0.320 % | 0.640 % | ok |
| 14-ConfirmDialogShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 14-ConfirmDialogShell | 0.373 % | 0.446 % | 0.891 % | ok |
| 15-ConfirmDialogShell-label.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 15-ConfirmDialogShell-label | 0.642 % | 0.540 % | 1.079 % | ok |
