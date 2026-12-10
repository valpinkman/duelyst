pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 32-MyPlayerPopoverShell.dom | 0.006 % | 0.000 % | 0.050 % | ok |
| 32-MyPlayerPopoverShell | 0.010 % | 0.002 % | 0.500 % | ok |
| 36-GamePlayerShell-mine.dom | 14.893 % | 0.000 % | 0.050 % | FAIL |
| 36-GamePlayerShell-mine | 17.777 % | 28.936 % | 57.871 % | ok |
| 38-GamePlayerShell-mine-hover.dom | 16.968 % | 0.000 % | 0.050 % | FAIL |
| 38-GamePlayerShell-mine-hover | 31.780 % | 4.525 % | 9.051 % | FAIL |
| 39-GamePlayerShell-opponent.dom | 14.522 % | 0.000 % | 0.050 % | FAIL |
| 39-GamePlayerShell-opponent | 19.539 % | 1.755 % | 3.511 % | FAIL |
