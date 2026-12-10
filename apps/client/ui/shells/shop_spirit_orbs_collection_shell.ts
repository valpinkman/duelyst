// pragma PKGS: shop

/*
 * Marionette shell for <duelyst-spirit-orbs> inside the shop (issue #105; was
 * views2/shop/shop_spirit_orbs_collection_view, which the orbs modal also
 * used and now hosts through <duelyst-spirit-orbs-modal>).
 *
 * ShopLayout shows this in its product region for the spirit orbs category
 * until the shop itself is ported (#60 row 16). The root keeps the old
 * `.shop-spirit-orbs-container` class, and the element inside is
 * `display: contents`, so the shop lays the products out as before.
 *
 * Besides what the modal shell does, it keeps the old orb-contents hint: a
 * second after a tab is shown, a Bootstrap tooltip to the left of its first
 * product, placed in `.shop-layout`. In the modal that container does not
 * exist, so Bootstrap never inserted the tip there and the modal shell has no
 * hint at all.
 */

'use strict';

// side-effect require: registers <duelyst-spirit-orbs>
require('../components/shop/spirit-orbs');

var RSX = require('@duelyst/data/resources');
var CONFIG = require('@duelyst/common/config');
var SDK = require('@duelyst/sdk');
var i18next = require('i18next');
var audio_engine = require('../../audio/audio_engine');
var InventoryManager = require('../managers/inventory_manager');
var ShopManager = require('../managers/shop_manager');
var SpiritOrbsProducts = require('../views2/shop/spirit_orbs_products');

/** how long the hint waits before it shows, in ms */
var TOOLTIP_DELAY = 1000;

var ShopSpiritOrbsCollectionShell = Backbone.Marionette.ItemView.extend({
  className: 'shop-spirit-orbs-container',

  template: function () {
    return '<duelyst-spirit-orbs></duelyst-spirit-orbs>';
  },

  events: {
    'orbs-tab-select': 'onTabSelect',
    'product-select': 'onSelectProduct',
    'card-set-link-out': 'onClickCardSetLinkOut',
  },

  selectedCardSetTab: null,
  tooltipElement: null,
  _tooltipTimeoutId: null,

  initialize: function (opts) {
    this.selectedCardSetTab = opts.selectedCardSetTab;
    this.listenTo(
      ShopManager.getInstance().productPurchaseCountsModel,
      'change',
      this.onPurchaseCountsChanged,
    );
  },

  _orbsEl: function () {
    return this.el.querySelector('duelyst-spirit-orbs');
  },

  onRender: function () {
    var orbs = this._orbsEl();
    orbs.wallet = InventoryManager.getInstance().walletModel;
    orbs.productSets = SpiritOrbsProducts.productSets(this.model);
    orbs.selected = SpiritOrbsProducts.initialTab(this.selectedCardSetTab);
    orbs.linkOutLabel = SpiritOrbsProducts.linkOutLabel;
    orbs.createZodiac = SpiritOrbsProducts.createZodiac;
  },

  onShow: function () {
    this.showTooltip(this._orbsEl().selected);
  },

  onPrepareForDestroy: function () {
    this.stopShowingTooltip();
  },

  onTabSelect: function (e) {
    var detail = e.originalEvent.detail;
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_tab_in.audio, CONFIG.SELECT_SFX_PRIORITY);
    if (detail.changed) {
      this.showTooltip(detail.name);
    }
  },

  onSelectProduct: function (e) {
    return SpiritOrbsProducts.confirmPurchase(this.model, e.originalEvent.detail.sku);
  },

  onClickCardSetLinkOut: function (e) {
    SpiritOrbsProducts.openCardSetLinkOut(e.originalEvent.detail.name);
  },

  onPurchaseCountsChanged: function () {
    if (SpiritOrbsProducts.isStarterBundleBought()) {
      var orbs = this._orbsEl();
      if (orbs != null) orbs.starterBundleHidden = true;
    }
  },

  /* region TOOLTIP (the old view's, verbatim but for when the target is found) */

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
        // the element renders a microtask after it connects, so the target is
        // looked up when the hint shows rather than when the tab is selected
        this.tooltipElement = this.$el.find('div.' + selectedSubCategory + ' li:first');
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
    }
  },

  /* endregion TOOLTIP */
});

module.exports = ShopSpiritOrbsCollectionShell;
