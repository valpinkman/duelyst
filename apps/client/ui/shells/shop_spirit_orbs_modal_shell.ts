// pragma PKGS: shop

/*
 * Marionette shell for <duelyst-spirit-orbs-modal> (docs/BACKBONE_REMOVAL_PLAN.md
 * §3.3, issue #105; was views2/shop/shop_spirit_orbs_modal).
 *
 * The main menu's set promo and the booster screen's buy button open it with
 * toggleModalViewByClass(ShopSpiritOrbsModalShell, { model, selectedCardSetTab }).
 * The shell keeps the old root class, the fade, the analytics page and the
 * opening sound. It reads the shop data and the managers into plain product
 * sets, hands the element the wallet and the booster pack collection to bind,
 * and turns the element's events into the confirm-purchase dialog, the
 * link-out and the tab sound.
 */

'use strict';

// side-effect require: registers <duelyst-spirit-orbs-modal>
require('../components/shop/spirit-orbs-modal');

var RSX = require('@duelyst/data/resources');
var CONFIG = require('@duelyst/common/config');
var Analytics = require('@duelyst/common/analytics');
var audio_engine = require('../../audio/audio_engine');
var Animations = require('../views/animations');
var InventoryManager = require('../managers/inventory_manager');
var ShopManager = require('../managers/shop_manager');
var SpiritOrbsProducts = require('../views2/shop/spirit_orbs_products');

var ShopSpiritOrbsModalShell = Backbone.Marionette.ItemView.extend({
  className: 'shop-spirit-orbs-modal',

  template: function () {
    return '<duelyst-spirit-orbs-modal></duelyst-spirit-orbs-modal>';
  },

  events: {
    'orbs-tab-select': 'onTabSelect',
    'product-select': 'onSelectProduct',
    'card-set-link-out': 'onClickCardSetLinkOut',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  selectedCardSetTab: null,

  initialize: function (opts) {
    this.selectedCardSetTab = opts.selectedCardSetTab;
    this.listenTo(
      ShopManager.getInstance().productPurchaseCountsModel,
      'change',
      this.onPurchaseCountsChanged,
    );
  },

  _modalEl: function () {
    return this.el.querySelector('duelyst-spirit-orbs-modal');
  },

  // The old modal gave its collection view a fresh, empty model, so the
  // products are always the packs: `null` below means the same.
  onRender: function () {
    var inventoryManager = InventoryManager.getInstance();
    var modal = this._modalEl();
    modal.wallet = inventoryManager.walletModel;
    modal.orbs = inventoryManager.boosterPacksCollection;
    modal.productSets = SpiritOrbsProducts.productSets(null);
    modal.selected = SpiritOrbsProducts.initialTab(this.selectedCardSetTab);
    modal.linkOutLabel = SpiritOrbsProducts.linkOutLabel;
    modal.createZodiac = SpiritOrbsProducts.createZodiac;
  },

  onShow: function () {
    Analytics.page('Shop', { path: '/#shop' });
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SHOW_SFX_PRIORITY);
  },

  onTabSelect: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SELECT_SFX_PRIORITY);
  },

  onSelectProduct: function (e) {
    return SpiritOrbsProducts.confirmPurchase(null, e.originalEvent.detail.sku);
  },

  onClickCardSetLinkOut: function (e) {
    SpiritOrbsProducts.openCardSetLinkOut(e.originalEvent.detail.name);
  },

  onPurchaseCountsChanged: function () {
    if (SpiritOrbsProducts.isStarterBundleBought()) {
      var modal = this._modalEl();
      if (modal != null) modal.starterBundleHidden = true;
    }
  },
});

module.exports = ShopSpiritOrbsModalShell;
