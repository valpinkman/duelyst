pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.059 % | 0.029 % | 0.059 % | ok |
| 02-MainMenuItemView | 2.419 % | 1.785 % | 3.571 % | ok, not gated |
| 36-ShopLayout.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 36-ShopLayout | 0.000 % | 0.000 % | 0.500 % | ok |
| 38-BoosterPackCollectionLayout.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 38-BoosterPackCollectionLayout | 0.186 % | 0.264 % | 0.528 % | ok |
| 39-ShopSpiritOrbsModalShell.dom | 0.134 % | 0.000 % | 0.050 % | FAIL |
| 39-ShopSpiritOrbsModalShell | 0.189 % | 0.000 % | 0.500 % | ok |
| 40-ShopSpiritOrbsModalShell-tab.dom | 0.133 % | 0.000 % | 0.050 % | FAIL |
| 40-ShopSpiritOrbsModalShell-tab | 0.191 % | 0.000 % | 0.500 % | ok |
| 41-ShopSpiritOrbsModalShell-promo.dom | 0.133 % | 0.000 % | 0.050 % | FAIL |
| 41-ShopSpiritOrbsModalShell-promo | 0.192 % | 0.000 % | 0.500 % | ok |
