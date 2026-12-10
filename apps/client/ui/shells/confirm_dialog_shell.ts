// pragma PKGS: alwaysloaded

/*
 * Marionette shell for <duelyst-confirm-dialog> (docs/BACKBONE_REMOVAL_PLAN.md
 * §3.3; issue #90, dialog kit part 1, #12 D4).
 *
 * Callers keep the old API: `new ConfirmDialogShell({ title, message,
 * buttonLabel })`, shown with NavigationManager.showDialogView(), and a
 * Backbone `confirm` or `cancel` event when it closes. The shell keeps the old
 * view's id and classes (and, like it, no fade). It cancels on the element's
 * `dialog-cancel`, on a click on its own root outside the dialog, and on a
 * user cancel attempt; it confirms on `dialog-confirm` and on a user skip or
 * confirm attempt (dialogs lock user-triggered navigation).
 */

'use strict';

// side-effect require: registers <duelyst-confirm-dialog>
require('../components/dialogs/confirm-dialog');

var CONFIG = require('@duelyst/common/config');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var audio_engine = require('../../audio/audio_engine');
var NavigationManager = require('../managers/navigation_manager');

var ConfirmDialogShell = Backbone.Marionette.ItemView.extend({
  id: 'app-confirm-dialog',
  className: 'modal prompt-modal',

  template: function () {
    return '<duelyst-confirm-dialog></duelyst-confirm-dialog>';
  },

  events: {
    click: 'onPress',
    'dialog-cancel': 'onCancel',
    'dialog-confirm': 'onConfirm',
  },

  onRender: function () {
    var dialog = this.el.querySelector('duelyst-confirm-dialog');
    dialog.heading = this.options.title || 'Are you sure you want to do that?';
    dialog.message = this.options.message;
    dialog.buttonLabel = this.options.buttonLabel;
  },

  // a click on the backdrop, outside the dialog
  onPress: function (e) {
    if (e.target === this.el) {
      this.onCancel(e);
    }
  },

  onShow: function () {
    // listen to specific user attempted actions as this is a dialog and dialogs block user actions
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_cancel, this.onCancel);
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_skip, this.onConfirm);
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_confirm, this.onConfirm);
  },

  onCancel: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_cancel.audio, CONFIG.CANCEL_SFX_PRIORITY);
    this.trigger('cancel');

    // destroy last to allow any events to occur
    NavigationManager.getInstance().destroyDialogView();
  },

  onConfirm: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_confirm.audio, CONFIG.CONFIRM_SFX_PRIORITY);
    this.trigger('confirm');

    // destroy last to allow any events to occur
    NavigationManager.getInstance().destroyDialogView();
  },
});

module.exports = ConfirmDialogShell;
