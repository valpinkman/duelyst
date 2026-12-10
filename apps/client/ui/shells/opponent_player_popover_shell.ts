// pragma PKGS: game

/*
 * Marionette shell for the opponent's <duelyst-player-popover>, the Mute menu
 * (docs/BACKBONE_REMOVAL_PLAN.md §3.3, issue #94).
 *
 * game_player_shell.ts shows this in its `.popover-region` for the other player
 * (and for both when spectating), calls show() when the general's portrait is
 * clicked, and game.ts calls showEmote() for an AI's emote. The shell keeps
 * the old layout's class names, which game.scss positions; the element inside
 * is `display: contents`.
 *
 * It owns the mute and the received emotes: an emote broadcast for this
 * player shows at most once per EMOTE_DELAY, and never while muted or while
 * this popover's options are open.
 */

'use strict';

// side-effect require: registers <duelyst-player-popover>
require('../components/player-popover/player-popover');

var SDK = require('@duelyst/sdk');
var CONFIG = require('@duelyst/common/config');
var EventBus = require('@duelyst/common/eventbus');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var i18next = require('i18next');
var audio_engine = require('../../audio/audio_engine');

var MUTE = 'mute';

/** The emote bubble's row for an emote id, or null when it is unknown or disabled. */
function bubbleEntry(emoteId) {
  var data = SDK.CosmeticsFactory.cosmeticForIdentifier(emoteId);
  if (data == null || !data.enabled) return null;
  return { id: data.id, img: data.img, title: data.title, canUse: true, canPurchase: false };
}

var OpponentPlayerPopoverShell = Backbone.Marionette.ItemView.extend({
  className: 'player-popover opponent-player',

  template: function () {
    return '<duelyst-player-popover></duelyst-player-popover>';
  },

  events: {
    'emote-select': 'onSelectOption',
  },

  _isMuted: false,
  _emoteReceivedAt: 0,

  _popoverEl: function () {
    return this.el.querySelector('duelyst-player-popover');
  },

  /* region LIFECYCLE */

  onRender: function () {
    var el = this._popoverEl();
    el.mine = false;
    el.options = [
      { id: MUTE, title: i18next.t('common.mute_button_label'), canUse: true, canPurchase: false },
    ];
  },

  onShow: function () {
    // listen for emotes
    this.listenTo(EventBus.getInstance(), EVENTS.show_emote, this.onEmoteReceived);
  },

  onDestroy: function () {
    this.hide();
  },

  /* endregion LIFECYCLE */

  /* region MUTE */

  getIsMuted: function () {
    return this._isMuted;
  },

  onSelectOption: function (event) {
    if (event.originalEvent.detail.id !== MUTE) return;
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_select.audio, CONFIG.SELECT_SFX_PRIORITY);
    this.stopShowingEmote();
    this.hideOptions();
    this._isMuted = true;
  },

  /* endregion MUTE */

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
    // don't show options when muted
    var el = this._popoverEl();
    if (el != null && !this._isMuted) el.showOptions();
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
    // don't show emote when muted or the options are open
    var el = this._popoverEl();
    if (el != null && !this._isMuted && !this.getIsShowingOptions()) {
      el.showEmote(bubbleEntry(emoteId));
    }
  },

  stopShowingEmote: function () {
    var el = this._popoverEl();
    if (el != null) el.stopShowingEmote();
  },

  /* endregion API */

  /* region EMOTES */

  onEmoteReceived: function (event) {
    var receivedTimestamp = Date.now();
    if (this._emoteReceivedAt + CONFIG.EMOTE_DELAY * 1000.0 <= receivedTimestamp) {
      this._emoteReceivedAt = receivedTimestamp;
      if (event.playerId && event.playerId != this.model.get('playerId')) return;
      this.showEmote(event.id);
    }
  },

  /* endregion EMOTES */
});

module.exports = OpponentPlayerPopoverShell;
