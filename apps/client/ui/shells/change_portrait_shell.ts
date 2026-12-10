/*
 * Marionette shell for <duelyst-change-portrait> (issue #91; was
 * views/item/change_portrait). A dialog, opened from the profile. The shell
 * builds the avatar list from the inventory and the shop's sales, rebuilds
 * it when a profile icon is added or removed, and runs a purchase: after the
 * purchase dialog, bought or not, a fresh avatar dialog opens again.
 */

'use strict';

// side-effect require: registers <duelyst-change-portrait>
require('../components/forms/change-portrait');

var _ = require('underscore');
var SDK = require('@duelyst/sdk');
var UtilsJavascript = require('@duelyst/common/utils/utils_javascript');
var Session = require('../../session2');
var InventoryManager = require('../managers/inventory_manager');
var NavigationManager = require('../managers/navigation_manager');
var ShopManager = require('../managers/shop_manager');
var FormPromptShell = require('./form_prompt_shell');

/** The cosmetics of `typeId` the player can see, owned ones last, newest first. */
function visibleCosmetics(typeId, withSales) {
  var inventory = InventoryManager.getInstance();
  var cosmetics = SDK.CosmeticsFactory.cosmeticsForType(typeId);
  var visible = [];
  for (var i = 0, il = cosmetics.length; i < il; i++) {
    var cosmeticData = cosmetics[i];
    var cosmeticId = cosmeticData.id;
    if (inventory.getCanSeeCosmeticById(cosmeticId)) {
      var copy = _.extend({}, cosmeticData);
      if (withSales) {
        var saleModel = ShopManager.getInstance().getActiveShopSaleModelForSku(cosmeticData.sku);
        if (saleModel != null) copy = _.extend(copy, saleModel.attributes);
      }
      copy._canUse = inventory.getCanUseCosmeticById(cosmeticId);
      copy._canPurchase = inventory.getCanPurchaseCosmeticById(cosmeticId);
      UtilsJavascript.arraySortedInsertByComparator(visible, copy, function (a, b) {
        return Number(a._canUse) - Number(b._canUse) || b.id - a.id;
      });
    }
  }
  return visible;
}

var ChangePortraitShell = FormPromptShell.extend({
  id: 'app-change-portrait',
  tag: 'duelyst-change-portrait',
  dialog: true,

  template: function () {
    return '<duelyst-change-portrait></duelyst-change-portrait>';
  },

  events: function () {
    return _.extend({}, FormPromptShell.prototype.events, {
      'cosmetic-purchase': 'onCosmeticPurchase',
    });
  },

  cosmeticTypeId: SDK.CosmeticsTypeLookup.ProfileIcon,
  withSales: true,

  setupForm: function (form) {
    form.cosmetics = visibleCosmetics(this.cosmeticTypeId, this.withSales);
  },

  onShow: function () {
    FormPromptShell.prototype.onShow.apply(this, arguments);
    this.listenTo(
      InventoryManager.getInstance().getCosmeticsCollection(),
      'add remove',
      this.onCosmeticsCollectionChange,
    );
  },

  onCosmeticsCollectionChange: function (cosmeticModel) {
    var cosmeticId = cosmeticModel != null && cosmeticModel.get('cosmetic_id');
    var cosmeticData = SDK.CosmeticsFactory.cosmeticForIdentifier(cosmeticId);
    if (cosmeticData != null && cosmeticData.typeId === this.cosmeticTypeId) {
      var form = this.getForm();
      if (form != null) this.setupForm(form);
    }
  },

  onCosmeticPurchase: function (e) {
    var detail = e.originalEvent.detail;
    var productData = SDK.CosmeticsFactory.cosmeticProductDataForIdentifier(detail.cosmeticId);
    var Shell = this.constructor;
    var reopen = function () {
      NavigationManager.getInstance().showDialogView(new Shell({ model: new Backbone.Model() }));
    };
    return NavigationManager.getInstance()
      .showDialogForConfirmPurchase(productData, detail.saleData)
      .then(reopen)
      .catch(reopen);
  },

  onSubmit: function (values, done, fail) {
    this.changeCosmetic(values.cosmeticId)
      .then(done)
      .catch(function (e) {
        fail(FormPromptShell.errorMessage(e));
      });
  },

  changeCosmetic: function (cosmeticId) {
    return Session.changePortrait(cosmeticId);
  },
});

ChangePortraitShell.visibleCosmetics = visibleCosmetics;

module.exports = ChangePortraitShell;
