// pragma PKGS: alwaysloaded

/*
 * Marionette shell for <duelyst-error-dialog> (docs/BACKBONE_REMOVAL_PLAN.md
 * §3.3; issue #90, dialog kit part 1, #12 D4).
 *
 * Callers keep the old API: `new ErrorDialogShell({ title, message,
 * background })`, shown with NavigationManager.showDialogView(), and a
 * Backbone `cancel` event when it closes. The shell keeps the old view's id,
 * classes and fade, plays the error sound on show, and closes on the
 * element's `dialog-cancel` or on any user cancel / skip / confirm attempt
 * (dialogs lock user-triggered navigation).
 */

'use strict';

// side-effect require: registers <duelyst-error-dialog>
require('../components/dialogs/error-dialog');

var CONFIG = require('@duelyst/common/config');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var i18next = require('i18next');
var audio_engine = require('../../audio/audio_engine');
var Animations = require('../views/animations');
var NavigationManager = require('../managers/navigation_manager');

var ErrorDialogShell = Backbone.Marionette.ItemView.extend({
  id: 'app-error-dialog',
  className: 'dialog prompt-modal',

  template: function () {
    return '<duelyst-error-dialog></duelyst-error-dialog>';
  },

  events: {
    'dialog-cancel': 'onCancel',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  onRender: function () {
    var dialog = this.el.querySelector('duelyst-error-dialog');
    dialog.heading = this.options.title || i18next.t('common.default_error_dialog_title');
    dialog.message = this.options.message;
    dialog.background = this.options.background;
  },

  onShow: function () {
    // listen to specific user attempted actions as this is a dialog and dialogs block user actions
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_cancel, this.onCancel);
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_skip, this.onCancel);
    this.listenToOnce(NavigationManager.getInstance(), EVENTS.user_attempt_confirm, this.onCancel);

    // play error audio
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_error.audio, CONFIG.ERROR_SFX_PRIORITY);
  },

  onCancel: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_cancel.audio, CONFIG.CANCEL_SFX_PRIORITY);
    NavigationManager.getInstance().destroyDialogView();
    this.trigger('cancel');
  },
});

module.exports = ErrorDialogShell;
