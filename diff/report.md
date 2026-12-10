pixelmatch threshold 0.1; a screen fails above max(floor, 2 x noise), the floor being 0.5 % for a whole frame and 0.05 % for a .dom image.

| Screen | Diff | Noise | Limit | Result |
| --- | --- | --- | --- | --- |
| 02-MainMenuItemView.dom | 0.352 % | 0.352 % | 0.703 % | ok |
| 02-MainMenuItemView | 1.522 % | 1.610 % | 3.221 % | ok, not gated |
| 36-ShopShell.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 36-ShopShell | 0.004 % | 0.000 % | 0.500 % | ok |
| 37-ShopShell-emotes.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 37-ShopShell-emotes | 0.004 % | 0.000 % | 0.500 % | ok |
| 38-ShopShell-profile-icons.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 38-ShopShell-profile-icons | 0.004 % | 0.000 % | 0.500 % | ok |
| 39-ShopShell-card-backs.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 39-ShopShell-card-backs | 0.004 % | 0.000 % | 0.500 % | ok |
| 40-ShopShell-card-skins.dom | 0.005 % | 0.000 % | 0.050 % | ok |
| 40-ShopShell-card-skins | 0.010 % | 0.000 % | 0.500 % | ok |
| 41-ShopShell-battle-maps.dom | 0.008 % | 0.000 % | 0.050 % | ok |
| 41-ShopShell-battle-maps | 0.010 % | 0.000 % | 0.500 % | ok |
| 42-ShopShell-bundles.dom | 0.545 % | 0.000 % | 0.050 % | FAIL |
| 42-ShopShell-bundles | 0.631 % | 0.033 % | 0.500 % | FAIL |
| 43-ShopShell-subcategory.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 43-ShopShell-subcategory | 0.004 % | 0.000 % | 0.500 % | ok |
| 44-ShopShell-search.dom | 0.004 % | 0.000 % | 0.050 % | ok |
| 44-ShopShell-search | 0.004 % | 0.000 % | 0.500 % | ok |
| 47-ShopSpiritOrbsModalShell.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 47-ShopSpiritOrbsModalShell | 0.000 % | 0.000 % | 0.500 % | ok |
| 48-ShopSpiritOrbsModalShell-tab.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 48-ShopSpiritOrbsModalShell-tab | 0.000 % | 0.000 % | 0.500 % | ok |
| 49-ShopSpiritOrbsModalShell-promo.dom | 0.000 % | 0.000 % | 0.050 % | ok |
| 49-ShopSpiritOrbsModalShell-promo | 0.000 % | 0.000 % | 0.500 % | ok |
