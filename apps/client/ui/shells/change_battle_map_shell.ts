/*
 * Marionette shell for <duelyst-change-battle-map> (issue #91; was
 * views/item/change_battle_map_dialog). A dialog, opened from deck select,
 * which listens for `success` to update its battle-map icon. It works like
 * the avatar dialog (change_portrait_shell) on the battle maps, without
 * sales, and marks the profile's current map.
 */

'use strict';

// side-effect require: registers <duelyst-change-battle-map>
require('../components/forms/change-battle-map');

var SDK = require('@duelyst/sdk');
var Session = require('../../session2');
var ProfileManager = require('../managers/profile_manager');
var ChangePortraitShell = require('./change_portrait_shell');

var ChangeBattleMapShell = ChangePortraitShell.extend({
  id: 'app-change-battlemap',
  tag: 'duelyst-change-battle-map',

  template: function () {
    return '<duelyst-change-battle-map></duelyst-change-battle-map>';
  },

  cosmeticTypeId: SDK.CosmeticsTypeLookup.BattleMap,
  withSales: false,

  setupForm: function (form) {
    ChangePortraitShell.prototype.setupForm.apply(this, arguments);
    form.selectedId = ProfileManager.getInstance().get('battle_map_id');
  },

  onCosmeticPurchase: function (e) {
    // the battle map's purchase dialog never carried sale data
    e.originalEvent.detail.saleData = undefined;
    return ChangePortraitShell.prototype.onCosmeticPurchase.apply(this, arguments);
  },

  changeCosmetic: function (cosmeticId) {
    return Session.changeBattlemap(cosmeticId);
  },

  onPrepareForDestroy: function () {
    var form = this.getForm();
    if (form != null) form.stopShowingPopover();
  },
});

module.exports = ChangeBattleMapShell;
