// pragma PKGS: shop

/*
 * Marionette shell for <duelyst-shop> (docs/BACKBONE_REMOVAL_PLAN.md §3.3,
 * issue #107; was views2/shop/shop_layout and its product views).
 *
 * The router shows it with showContentView(new ShopShell()). The shell keeps
 * the old `.shop-layout` root, the fade, the analytics page, the Zendesk
 * widget toggle and the scene blur it holds while shown. It reads the shop
 * data and the managers into what each category shows (what the old layout's
 * showProductCategory and the item views' serializeModel did), hands the
 * element the wallet, orbs, cosmetics and specials to bind, and turns the
 * element's events into the confirm-purchase dialog, the gift code dialog,
 * the sounds, the overlay scrollbars and the spirit orbs' contents hint
 * (#105's shop_spirit_orbs_collection_shell held that hint until now).
 */

'use strict';

// side-effect require: registers <duelyst-shop>
require('../components/shop/shop');

var _ = require('underscore');
var SDK = require('@duelyst/sdk');
var RSX = require('@duelyst/data/resources');
var CONFIG = require('@duelyst/common/config');
var Analytics = require('@duelyst/common/analytics');
var EventBus = require('@duelyst/common/eventbus');
var EVENTS = require('@duelyst/common/event_types');
var UtilsJavascript = require('@duelyst/common/utils/utils_javascript');
var ShopData = require('@duelyst/data/shop.json');
var i18next = require('i18next');
var Scene = require('../../view/Scene');
var UtilsUI = require('../utils_ui');
var audio_engine = require('../../audio/audio_engine');
var Animations = require('../views/animations');
var ShopManager = require('../managers/shop_manager');
var InventoryManager = require('../managers/inventory_manager');
var NavigationManager = require('../managers/navigation_manager');
var NewPlayerManager = require('../managers/new_player_manager');
var RedeemGiftCodeShell = require('./redeem_gift_code_shell');
var SpiritOrbsProducts = require('../views2/shop/spirit_orbs_products');

/** the cosmetics type each grid category lists */
var COSMETIC_CATEGORIES = {
  emotes: SDK.CosmeticsTypeLookup.Emote,
  'profile-icons': SDK.CosmeticsTypeLookup.ProfileIcon,
  'card-backs': SDK.CosmeticsTypeLookup.CardBack,
  'card-skins': SDK.CosmeticsTypeLookup.CardSkin,
  'battle-maps': SDK.CosmeticsTypeLookup.BattleMap,
};

/** how long the orb contents hint waits before it shows, in ms */
var TOOLTIP_DELAY = 1000;

/* region DATA */

function ownsCosmetic(id) {
  return InventoryManager.getInstance()
    .getCosmeticsCollection()
    .find(function (c) {
      return parseInt(c.get('cosmetic_id')) === id;
    });
}

/** the old collection view's comparator */
function compareProducts(a, b) {
  return (
    (a.order_id || 0) - (b.order_id || 0) ||
    (a.faction_id || 0) - (b.faction_id || 0) ||
    (a.general_id || 0) - (b.general_id || 0) ||
    (b.rarity_id || 0) - (a.rarity_id || 0) ||
    (a.id || 0) - (b.id || 0)
  );
}

/** what the old item view's serializeModel and bindProductImage read */
function shapeProduct(source) {
  var view = _.extend({}, source);
  view.spirit_cost = view.rarity_id
    ? SDK.RarityFactory.rarityForIdentifier(view.rarity_id).spiritCostCosmetic
    : 0;
  var saleModel = ShopManager.getInstance().getActiveShopSaleModelForSku(view.sku);
  if (saleModel != null) {
    view = _.extend(view, saleModel.attributes);
    view.price = saleModel.get('sale_price');
  }

  var iconImageResource = RSX[source.icon_image_resource_name];
  var iconUrl;
  if (iconImageResource != null) {
    iconUrl = iconImageResource.is16Bit
      ? iconImageResource.img
      : RSX.getResourcePathForScale(iconImageResource.img, CONFIG.resourceScaleCSS);
  } else {
    iconUrl = RSX.getResourcePathForScale(source.icon_image_url, CONFIG.resourceScaleCSS);
  }

  // only products with a rarity: the factory logs an error for a missing one
  // (bundles have none), and the old view looked it up only while searching
  var rarity = source.rarity_id ? SDK.RarityFactory.rarityForIdentifier(source.rarity_id) : null;
  var viewRarity = view.rarity_id ? SDK.RarityFactory.rarityForIdentifier(view.rarity_id) : null;
  return {
    source: source,
    view: view,
    iconUrl: iconUrl,
    rarityName: rarity ? rarity.name : '',
    viewRarityName: viewRarity ? viewRarity.name : '',
    viewRarityHex: viewRarity ? viewRarity.hex : '',
  };
}

/** the old collection view's tabs: every sub-category in product order, ordered, `all` first */
function subCategories(products, ordering) {
  var categories = _.uniq(
    _.map(products, function (p) {
      return p.sub_category_name;
    }),
  );
  if (ordering != null) {
    categories = _.sortBy(categories, function (category) {
      var index = ordering.indexOf(category);
      return index != -1 ? index : 100;
    });
  }
  categories.unshift('all');
  if (categories.length == 1) return [];
  return _.map(categories, function (category) {
    return {
      title: category,
      localized_title: SDK.CosmeticsFactory.localizedSubTypeTitle(category),
    };
  });
}

/** The old showProductCategory: the grid's products and tabs, or null for the other categories. */
function gridFor(category) {
  var products = null;
  var ordering = null;
  var cosmeticsType = COSMETIC_CATEGORIES[category];
  if (cosmeticsType != null) {
    products = _.map(SDK.CosmeticsFactory.cosmeticProductDataForType(cosmeticsType), function (p) {
      p.is_purchased = ownsCosmetic(p.id) || false;
      return p;
    });
    ordering = SDK.CosmeticsFactory.visibleCosmeticSubTypesForType(cosmeticsType);
  } else if (category === 'bundles') {
    products = _.map(_.values(ShopData.bundles), function (p) {
      return _.clone(p);
    });
  } else if (category === 'sales') {
    products = _.map(ShopManager.getInstance().getMappedActiveShopSaleDatas(), function (p) {
      if (ownsCosmetic(p.id)) {
        p.is_purchased = true;
      }
      return p;
    });
  }
  if (products == null) return null;
  return {
    products: products.slice().sort(compareProducts).map(shapeProduct),
    subCategories: subCategories(products, ordering),
  };
}

/** jQuery's .data(): a data attribute that reads back as a number became one */
function jqueryData(value) {
  return value !== '' && +value + '' === value ? +value : value;
}

/* endregion DATA */

var ShopShell = Backbone.Marionette.ItemView.extend({
  className: 'shop-layout',

  template: function () {
    return '<duelyst-shop></duelyst-shop>';
  },

  events: {
    'shop-category-select': 'onCategorySelect',
    'shop-subcategory-select': 'onSubCategorySelect',
    'shop-product-select': 'onSelectProduct',
    'shop-special-select': 'onSelectSpecial',
    'shop-region-change': 'bindScrollbars',
    'redeem-gift-code': 'onRedeemGiftCodePressed',
    'orbs-tab-select': 'onOrbsTabSelect',
    'product-select': 'onSelectOrbProduct',
    'card-set-link-out': 'onClickCardSetLinkOut',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  _previousBlurProgramKey: null,
  _screenBlurId: null,
  // the old layout gave the orbs category a fresh, empty model
  _orbsModel: null,
  tooltipElement: null,
  _tooltipTimeoutId: null,

  initialize: function () {
    this._orbsModel = new Backbone.Model();
    this.listenTo(
      ShopManager.getInstance().productPurchaseCountsModel,
      'change',
      this.onPurchaseCountsChanged,
    );
  },

  _shopEl: function () {
    return this.el.querySelector('duelyst-shop');
  },

  _region: function () {
    return this.el.querySelector('.shop-product-collection-region');
  },

  onRender: function () {
    var inventoryManager = InventoryManager.getInstance();
    var shopManager = ShopManager.getInstance();
    var shop = this._shopEl();
    shop.wallet = inventoryManager.walletModel;
    shop.orbs = inventoryManager.boosterPacksCollection;
    shop.cosmetics = inventoryManager.getCosmeticsCollection();
    shop.specials = shopManager.availableSpecials;
    shop.hasSpecials = shopManager.hasAnyEarnedSpecials();
    shop.hasSales = shopManager.getMappedActiveShopSaleDatas().length != 0;
    shop.linkOutLabel = SpiritOrbsProducts.linkOutLabel;
    shop.createZodiac = SpiritOrbsProducts.createZodiac;
    this.showProductCategory('spirit-orbs');
  },

  onShow: function () {
    Analytics.page('Shop', { path: '/#shop' });

    // show ZENDSEK widget
    window.zE && window.zE.show && window.zE.show();

    // blur scene
    this._previousBlurProgramKey = Scene.getInstance().getFX().surfaceBlurShaderProgramKey;
    if (this._screenBlurId == null) {
      this._screenBlurId = UtilsJavascript.generateIncrementalId();
    }
    Scene.getInstance().getFX().screenBlurShaderProgramKey = 'BlurFullScreenMega';
    Scene.getInstance().getFX().requestBlurScreen(this._screenBlurId);

    this.listenTo(EventBus.getInstance(), EVENTS.resize, this.bindScrollbars);
    this._showTooltipForCategory();
  },

  onPrepareForDestroy: function () {
    this.stopShowingTooltip();
    Scene.getInstance().getFX().screenBlurShaderProgramKey = this._previousBlurProgramKey;
    Scene.getInstance().getFX().requestUnblurScreen(this._screenBlurId);

    // hide ZENDSEK widget
    window.zE && window.zE.hide && window.zE.hide();
  },

  /* region CATEGORIES */

  onCategorySelect: function (e) {
    var category = e.originalEvent.detail.category;
    var shop = this._shopEl();
    if (category !== shop.category) {
      audio_engine
        .current()
        .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SELECT_SFX_PRIORITY);
      this.showProductCategory(category);
      this._showTooltipForCategory();
    }
  },

  showProductCategory: function (category) {
    var shop = this._shopEl();
    this.stopShowingTooltip();
    var grid = gridFor(category);
    shop.products = grid != null ? grid.products : null;
    shop.subCategories = grid != null ? grid.subCategories : [];
    if (grid == null && category !== 'specials') {
      // the spirit orbs, as a fresh collection view read them
      shop.productSets = SpiritOrbsProducts.productSets(this._orbsModel);
      shop.orbTab = SpiritOrbsProducts.initialTab(null);
      shop.starterBundleHidden = false;
    }
    shop.category = category;
    if (category === 'specials') {
      ShopManager.getInstance().availableSpecials.each(function (m) {
        NewPlayerManager.getInstance().setModuleStage(m.id.toLowerCase(), 'read');
      });
    }
  },

  onSubCategorySelect: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SELECT_SFX_PRIORITY);
  },

  bindScrollbars: function () {
    var region = this._region();
    if (region != null) UtilsUI.overlayScrollbars(this.$el, region);
  },

  /* endregion CATEGORIES */

  /* region PURCHASE */

  onSelectProduct: function (e) {
    var detail = e.originalEvent.detail;
    var productData = detail.product;
    var saleData: Record<string, any> = {};
    var saleId = jqueryData(detail.saleId);
    var salePriceStr = jqueryData(detail.salePrice);
    if (saleId != null && saleId != '') {
      saleData.saleId = saleId;
    }
    if (salePriceStr != null && salePriceStr != '' && !_.isNaN(parseInt(salePriceStr))) {
      saleData.salePrice = parseInt(salePriceStr);
    }

    if (productData.category_id == 'bundles') {
      productData = _.extend({}, productData, {
        name: i18next.t('shop.' + productData.name),
        description: i18next.t('shop.' + productData.description),
      });
    }
    return NavigationManager.getInstance()
      .showDialogForConfirmPurchase(productData, saleData)
      .catch(function () {
        // do nothing on cancel
      });
  },

  onSelectSpecial: function (e) {
    var productData = ShopData.earned_specials[e.originalEvent.detail.sku];
    var packProductData = _.extend(
      {
        cover_image_url: 'resources/play/play_mode_rankedladder.jpg',
      },
      productData,
    );
    packProductData = _.extend(packProductData, {
      name: i18next.t('shop.' + productData.name),
      description: i18next.t('shop.' + productData.description),
    });
    return NavigationManager.getInstance()
      .showDialogForConfirmPurchase(packProductData)
      .catch(function () {
        // do nothing on cancel
      });
  },

  onRedeemGiftCodePressed: function () {
    NavigationManager.getInstance().showModalView(new RedeemGiftCodeShell());
  },

  /* endregion PURCHASE */

  /* region SPIRIT ORBS */

  onOrbsTabSelect: function (e) {
    var detail = e.originalEvent.detail;
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SELECT_SFX_PRIORITY);
    if (detail.changed) {
      this.showTooltip(detail.name);
    }
  },

  onSelectOrbProduct: function (e) {
    return SpiritOrbsProducts.confirmPurchase(this._orbsModel, e.originalEvent.detail.sku);
  },

  onClickCardSetLinkOut: function (e) {
    SpiritOrbsProducts.openCardSetLinkOut(e.originalEvent.detail.name);
  },

  onPurchaseCountsChanged: function () {
    if (SpiritOrbsProducts.isStarterBundleBought()) {
      var shop = this._shopEl();
      if (shop != null) shop.starterBundleHidden = true;
    }
  },

  _showTooltipForCategory: function () {
    var shop = this._shopEl();
    if (shop.category !== 'specials' && shop.products == null) {
      this.showTooltip(shop.orbTab);
    }
  },

  /* endregion SPIRIT ORBS */

  /* region TOOLTIP (the old orbs view's, verbatim but for when the target is found) */

  showTooltip: function (selectedSubCategory) {
    // Destroy old tooltip and tooltip timeout to make sure only new one displays
    this.stopShowingTooltip();

    var title = '<p>' + i18next.t('shop.orb_contents_instructions') + '</p>';
    if (selectedSubCategory != null) {
      var cardSetData = SDK.CardSetFactory.cardSetForDevName(selectedSubCategory);
      if (cardSetData != null && cardSetData.isUnlockableThroughOrbs) {
        title =
          '<p>' +
          i18next.t('shop.eyos_orb_contents_instructions', { card_set_name: cardSetData.name }) +
          '</p>';
        if (!InventoryManager.getInstance().canBuyPacksForCardSet(cardSetData.id)) {
          title =
            '<p>' +
            i18next.t('shop.eyos_orb_set_complete_message', { card_set_name: cardSetData.name }) +
            '</p>';
        }
      }
    }
    this._tooltipTimeoutId = setTimeout(
      function () {
        this._tooltipTimeoutId = null;
        // the elements render a microtask after they connect, so the target
        // is looked up when the hint shows rather than when the tab is selected
        this.tooltipElement = this.$el.find(
          '.shop-spirit-orbs-container div.' + selectedSubCategory + ' li:first',
        );
        this.tooltipElement.tooltip({
          container: '.shop-layout',
          animation: false,
          html: true,
          title: title,
          template:
            "<div class='tooltip spirit-orb-product-popover'><div class='tooltip-arrow'></div><div class='tooltip-inner'></div></div>",
          placement: 'left',
          trigger: 'manual',
        });
        this.tooltipElement.tooltip('show');
      }.bind(this),
      TOOLTIP_DELAY,
    );
  },

  stopShowingTooltip: function () {
    if (this._tooltipTimeoutId != null) {
      clearTimeout(this._tooltipTimeoutId);
      this._tooltipTimeoutId = null;
    }
    if (this.tooltipElement) {
      this.tooltipElement.tooltip('destroy');
      this.tooltipElement = null;
    }
  },

  /* endregion TOOLTIP */
});

module.exports = ShopShell;
