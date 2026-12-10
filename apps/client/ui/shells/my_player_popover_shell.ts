// pragma PKGS: game

/*
 * Marionette shell for my general's <duelyst-player-popover>, the emote
 * picker (docs/BACKBONE_REMOVAL_PLAN.md §3.3, issue #94).
 *
 * game_player_shell.ts shows this in its `.popover-region` for my own player (both
 * players in sandbox), calls show() when the general's portrait is clicked,
 * and game.ts calls showEmote() for an AI's emote. The shell keeps the old
 * layout's class names, which game.scss positions; the element inside is
 * `display: contents`.
 *
 * Properties in, events out: the shell builds the emote lists from the
 * inventory and the shop (components/player-popover/emote-lists.ts), keeps
 * each emote's usability live while the cosmetics inventory changes, and
 * turns the element's events into sounds, a purchase dialog or a broadcast
 * emote (at most one per EMOTE_DELAY).
 */

'use strict';

// side-effect require: registers <duelyst-player-popover>
require('../components/player-popover/player-popover');

var SDK = require('@duelyst/sdk');
var CONFIG = require('@duelyst/common/config');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var audio_engine = require('../../audio/audio_engine');
var NetworkManager = require('../../networkManager');
var InventoryManager = require('../managers/inventory_manager');
var NavigationManager = require('../managers/navigation_manager');
var EmoteLists = require('../components/player-popover/emote-lists');

function inventory() {
  return InventoryManager.getInstance();
}

/** The emote bubble's row for an emote id, or null when it is unknown or disabled. */
function bubbleEntry(emoteId) {
  var data = SDK.CosmeticsFactory.cosmeticForIdentifier(emoteId);
  if (data == null || !data.enabled) return null;
  return { id: data.id, img: data.img, title: data.title, canUse: true, canPurchase: false };
}

var MyPlayerPopoverShell = Backbone.Marionette.ItemView.extend({
  className: 'player-popover my-player',

  template: function () {
    return '<duelyst-player-popover></duelyst-player-popover>';
  },

  events: {
    'emote-select': 'onSelectEmote',
    'emote-page': 'onPage',
  },

  _lists: null,
  _emoteSentAt: 0,

  /* region LIFECYCLE */

  initialize: function () {
    var playerId = this.model.get('playerId');
    var canSee = function (emote) {
      return (
        inventory().getCanSeeCosmeticById(emote.id) &&
        (emote.category !== SDK.EmoteCategory.Faction ||
          emote.generalId ===
            SDK.Cards.getBaseCardId(
              SDK.GameSession.getInstance().getPlayerSetupDataForPlayerId(playerId).generalId,
            ))
      );
    };
    this._lists = EmoteLists.buildEmoteLists(
      SDK.CosmeticsFactory.cosmeticsForType(SDK.CosmeticsTypeLookup.Emote),
      SDK.EmoteCategory,
      {
        canSee: canSee,
        canUse: function (id) {
          return inventory().getCanUseCosmeticById(id);
        },
        canPurchase: function (id) {
          return inventory().getCanPurchaseCosmeticById(id);
        },
        canAlwaysUse: function (id) {
          return inventory().getCanAlwaysUseCosmeticById(id);
        },
        has: function (id) {
          return inventory().hasCosmeticById(id);
        },
        sale: function (sku) {
          // ShopManager is the window global application.ts sets, as the old
          // layout used it
          var saleModel = ShopManager.getInstance().getActiveShopSaleModelForSku(sku);
          return saleModel != null ? saleModel.attributes : null;
        },
      },
    );
  },

  _popoverEl: function () {
    return this.el.querySelector('duelyst-player-popover');
  },

  _sync: function () {
    var el = this._popoverEl();
    if (el == null) return;
    el.categories = this._lists.categories;
    el.emotesByCategory = this._lists.emotesByCategory;
    el.textEmotes = this._lists.textEmotes;
  },

  onRender: function () {
    var el = this._popoverEl();
    el.mine = true;
    this._sync();
    el.setCategory(SDK.EmoteCategory.Default);
  },

  onShow: function () {
    // what each emote item view did on show: keep its usability live
    this.listenTo(
      inventory().getCosmeticsCollection(),
      'add remove',
      this.onCosmeticsCollectionChange,
    );
  },

  onDestroy: function () {
    this.hide();
  },

  /* endregion LIFECYCLE */

  /* region API (game_player_shell.ts, game.ts) */

  show: function () {
    this.stopShowingEmote();
    this.showOptions();
  },

  hide: function () {
    this.stopShowingEmote();
    this.hideOptions();
  },

  showOptions: function () {
    var el = this._popoverEl();
    if (el != null) el.showOptions();
  },

  hideOptions: function () {
    var el = this._popoverEl();
    if (el != null) el.hideOptions();
  },

  getIsShowingOptions: function () {
    var el = this._popoverEl();
    return el != null && el.isShowingOptions;
  },

  showEmote: function (emoteId) {
    var el = this._popoverEl();
    if (el != null) el.showEmote(bubbleEntry(emoteId));
  },

  stopShowingEmote: function () {
    var el = this._popoverEl();
    if (el != null) el.stopShowingEmote();
  },

  /* endregion API */

  /* region EVENTS */

  onCosmeticsCollectionChange: function (cosmeticModel) {
    var emoteId = cosmeticModel != null ? cosmeticModel.get('cosmetic_id') : null;
    if (emoteId == null) return;
    this._lists = EmoteLists.withUsability(
      this._lists,
      emoteId,
      inventory().getCanUseCosmeticById(emoteId),
      inventory().getCanPurchaseCosmeticById(emoteId),
    );
    this._sync();
  },

  onPage: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_collection_next.audio, CONFIG.SELECT_SFX_PRIORITY);
  },

  onSelectEmote: function (event) {
    var detail = event.originalEvent.detail;
    var emoteId = detail.id;
    if (emoteId == null) return;

    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_select.audio, CONFIG.SELECT_SFX_PRIORITY);

    if (inventory().getCanPurchaseCosmeticById(emoteId)) {
      // buy emote
      var productData = SDK.CosmeticsFactory.cosmeticProductDataForIdentifier(emoteId);
      var saleData: Record<string, any> = {};
      if (detail.saleId) {
        saleData.saleId = detail.saleId;
        saleData.salePrice = detail.salePrice;
      }
      return NavigationManager.getInstance()
        .showDialogForConfirmPurchase(productData, saleData)
        .catch(function () {
          // do nothing on cancel
        });
    } else if (inventory().getCanUseCosmeticById(emoteId)) {
      // broadcast emote
      var emoteTimestamp = Date.now();
      if (this._emoteSentAt + CONFIG.EMOTE_DELAY * 1000.0 <= emoteTimestamp) {
        this._emoteSentAt = emoteTimestamp;
        NetworkManager.getInstance().broadcastGameEvent({
          type: EVENTS.show_emote,
          id: emoteId,
          playerId: this.model.get('playerId'),
          timestamp: emoteTimestamp,
        });
      }

      // show emote
      this.showEmote(emoteId);
    }
  },

  /* endregion EVENTS */
});

module.exports = MyPlayerPopoverShell;
