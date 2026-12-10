// pragma PKGS: alwaysloaded

/*
 * Marionette shell for <duelyst-activity-dialog> (docs/BACKBONE_REMOVAL_PLAN.md
 * §3.3; issue #90, dialog kit part 1, #12 D4).
 *
 * Callers keep the old API: `new ActivityDialogShell({ title, allowCancel,
 * background })`, shown with NavigationManager.showDialogView() and usually
 * destroyed with destroyDialogView() once the work it covers is done. When
 * `allowCancel` shows the cancel button, the element's `dialog-cancel` plays
 * the cancel sound, fires the Backbone `cancel` event, then closes it.
 */

'use strict';

// side-effect require: registers <duelyst-activity-dialog>
require('../components/dialogs/activity-dialog');

var CONFIG = require('@duelyst/common/config');
var RSX = require('@duelyst/data/resources');
var i18next = require('i18next');
var audio_engine = require('../../audio/audio_engine');
var Animations = require('../views/animations');
var NavigationManager = require('../managers/navigation_manager');

var ActivityDialogShell = Backbone.Marionette.ItemView.extend({
  id: 'app-activity-dialog',
  className: 'dialog',

  template: function () {
    return '<duelyst-activity-dialog></duelyst-activity-dialog>';
  },

  events: {
    'dialog-cancel': 'hideDialog',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  onRender: function () {
    var dialog = this.el.querySelector('duelyst-activity-dialog');
    dialog.heading = this.options.title || i18next.t('common.loading_dialog_one_moment_label');
    dialog.allowCancel = !!this.options.allowCancel;
    dialog.background = this.options.background;
  },

  hideDialog: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_cancel.audio, CONFIG.CANCEL_SFX_PRIORITY);
    this.trigger('cancel');

    // destroy last to allow any events to occur
    NavigationManager.getInstance().destroyDialogView();
  },
});

module.exports = ActivityDialogShell;
