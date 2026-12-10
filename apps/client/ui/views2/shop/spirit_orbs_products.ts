// pragma PKGS: shop

/*
 * What the old ShopSpiritOrbsCollectionView read from the shop data and the
 * managers, for the two shells that host <duelyst-spirit-orbs> (issue #105):
 * shells/shop_spirit_orbs_modal_shell.ts and
 * shells/shop_spirit_orbs_collection_shell.ts. Kept out of shells/ because it
 * is not a shell (test/unit/misc/screen_census.js counts that folder).
 */

'use strict';

var _ = require('underscore');
var RSX = require('@duelyst/data/resources');
var ShopData = require('@duelyst/data/shop.json');
var SDK = require('@duelyst/sdk');
var NavigationManager = require('../../managers/navigation_manager');
var ProfileManager = require('../../managers/profile_manager');
var ShopManager = require('../../managers/shop_manager');
var InventoryManager = require('../../managers/inventory_manager');
var ZodiacSymbolModel = require('../../models/zodiac_symbol');
var openUrl = require('@duelyst/common/openUrl');
var i18next = require('i18next');

// the card sets the shop offers orbs for, in tab order
var CARD_SET_KEYS = [
  'Core',
  'Shimzar',
  'CombinedUnlockables',
  'FirstWatch',
  'Wartech',
  'Coreshatter',
];

/** The shop categories shown: the model's `shopKeysToDisplay`, else the packs. */
function shopKeysToDisplay(model) {
  var keys = model != null ? model.get('shopKeysToDisplay') : null;
  if (keys == null || keys.length == 0) {
    keys = ['packs'];
  }
  return keys;
}

/** The old serializeModel(): one set per enabled card set, each with its buyable packs. */
function productSets(model) {
  var packProductsData = {};
  var keys = shopKeysToDisplay(model);
  for (var i = 0; i < keys.length; i++) {
    var includedShopDatas = ShopData[keys[i]];
    if (includedShopDatas != null) {
      packProductsData = _.extend(packProductsData, includedShopDatas);
    }
  }

  var packProductSetsByCardSet = {};
  var packProductSets = [];
  for (var i = 0; i < CARD_SET_KEYS.length; i++) {
    var cardSetId = SDK.CardSet[CARD_SET_KEYS[i]];
    var cardSetData = SDK.CardSetFactory.cardSetForIdentifier(cardSetId);
    if (cardSetData != null && cardSetData.enabled) {
      var packProductSet = {
        name: (cardSetData.devName || cardSetData.name).toLocaleLowerCase(),
        title: cardSetData.name || cardSetData.title,
        cardSetId: cardSetId,
        packProducts: [],
      };
      packProductSetsByCardSet[cardSetId] = packProductSet;
      packProductSets.push(packProductSet);
    }
  }

  var packProductKeys = Object.keys(packProductsData);
  for (var i = 0; i < packProductKeys.length; i++) {
    // written onto the shared shop data itself, as the old view did
    var packProductData = packProductsData[packProductKeys[i]];
    var packProductCardSet = packProductData.card_set || SDK.CardSet.Core;
    var packProductSet = packProductSetsByCardSet[packProductCardSet];

    packProductData.purchase_count = ShopManager.getInstance().getPurchaseCount(
      packProductData.sku,
    );
    packProductData.is_purchase_limit_reached =
      packProductData.purchase_limit > 0 &&
      packProductData.purchase_count >= packProductData.purchase_limit;
    packProductData.set_id = packProductCardSet;
    packProductData.localized_name = i18next.t('shop.' + packProductData.name, {
      count: packProductData.qty,
    });
    packProductData.set_is_complete =
      !InventoryManager.getInstance().canBuyPacksForCardSet(packProductCardSet);

    if (
      packProductSet != null &&
      !packProductData.is_purchase_limit_reached &&
      (packProductData.sku !== 'STARTERBUNDLE_201604' ||
        !ProfileManager.getInstance().get('has_purchased_starter_bundle'))
    ) {
      packProductSet.packProducts.push(packProductData);
    }
  }

  return _.filter(packProductSets, function (set) {
    return set.packProducts.length != 0;
  });
}

/** The tab the view opened on: the caller's, else the core set. */
function initialTab(selectedCardSetTab) {
  if (selectedCardSetTab != null) {
    return selectedCardSetTab;
  }
  return SDK.CardSetFactory.cardSetForIdentifier(SDK.CardSet.Core).devName;
}

/** The link-out label for a tab, or null when the button stays hidden. */
function linkOutLabel(name) {
  var cardSetData = SDK.CardSetFactory.cardSetForDevName(name);
  if (cardSetData == null || cardSetData.isPreRelease || !cardSetData.cardSetUrl) {
    return null;
  }
  return i18next.t('shop.view_cards_in_set', { setName: cardSetData.name });
}

function openCardSetLinkOut(name) {
  var url = 'https://cards.duelyst.com/';
  var cardSetData = SDK.CardSetFactory.cardSetForDevName(name);
  if (cardSetData != null && cardSetData.cardSetUrl != null) {
    url = cardSetData.cardSetUrl;
    // Skip hero image
    url += '#lyonar';
  }
  openUrl(url);
}

function createZodiac(canvas) {
  return new ZodiacSymbolModel({ canvas: canvas });
}

/** True once the starter bundle has been bought: the old view hid its product then. */
function isStarterBundleBought() {
  return ShopManager.getInstance().getPurchaseCount(ShopData.packs.STARTERBUNDLE_201604.sku) > 0;
}

/** The old onSelectProduct(): open the confirm-purchase dialog for a sku. */
function confirmPurchase(model, productSku) {
  var productData;
  var keys = shopKeysToDisplay(model);
  for (var i = 0; i < keys.length; i++) {
    productData = ShopData[keys[i]][productSku];
    if (productData != null) {
      break;
    }
  }

  if (productData == null) {
    console.warn('Error in ShopSpiritOrbsCollectionView:onSelectProduct - No product data found');
    return;
  }

  var packProductData = _.extend(
    {
      cover_image_url: 'resources/play/play_mode_rankedladder.jpg',
    },
    productData,
  );
  // Localize name and description
  packProductData = _.extend(packProductData, {
    name: i18next.t('shop.' + packProductData.name, { count: packProductData.qty }),
    description: i18next.t('shop.' + packProductData.description),
  });
  if (packProductData.icon_image_resource_name == null) {
    packProductData.icon_image_url = RSX.shop_1_orb.img;
  }

  var saleData: Record<string, any> = {};
  var saleModel = ShopManager.getInstance().getActiveShopSaleModelForSku(productSku);
  // From here on, the sale information should operate only on passed through information, otherwise sales could expire mid flow
  if (saleModel != null) {
    saleData.salePrice = saleModel.get('sale_price');
    saleData.saleId = saleModel.get('sale_id');
  }
  console.log(saleData);

  return NavigationManager.getInstance()
    .showDialogForConfirmPurchase(packProductData, saleData)
    .catch(function () {
      // do nothing on cancel
    });
}

module.exports = {
  productSets: productSets,
  initialTab: initialTab,
  linkOutLabel: linkOutLabel,
  openCardSetLinkOut: openCardSetLinkOut,
  createZodiac: createZodiac,
  isStarterBundleBought: isStarterBundleBought,
  confirmPurchase: confirmPurchase,
};
