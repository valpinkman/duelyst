// pragma PKGS: alwaysloaded

/*
 * The abstract Marionette shell for the Lit forms (issue #91, dialog kit
 * part 2, #12 D4): what views/item/form_prompt_modal and form_prompt_dialog
 * did around their templates, for an element extending
 * components/forms/form-prompt.ts. One concrete shell per form extends it,
 * sets `tag` and a template that is that tag alone (and `dialog: true` for
 * one shown with showDialogView), and implements `onSubmit(values, done,
 * fail)`.
 *
 * The element owns the panels, the timings and the validation; the shell
 * owns what touches the app: the confirm / error sounds, the user-navigation
 * lock while a submission is under way, the player's confirm (Enter) and
 * cancel, closing, and the Backbone `success` / `error` events callers
 * listen for.
 *
 *   modal  - closes on `prompt-cancel` (and, through the navigation manager,
 *            on any `.btn-user-cancel`); submits on a user-triggered confirm
 *   dialog - dialogs lock user-triggered navigation, so it listens for the
 *            user's cancel / confirm *attempts* instead; it cannot be
 *            cancelled while submitting, hides its close button then, focuses
 *            its first input on show and closes itself after a success
 */

'use strict';

var CONFIG = require('@duelyst/common/config');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var audio_engine = require('../../audio/audio_engine');
var Animations = require('../views/animations');
var NavigationManager = require('../managers/navigation_manager');

var FormPromptShell = Backbone.Marionette.ItemView.extend({
  className: 'modal prompt-modal',

  /** the element's tag; set by each concrete shell */
  tag: null,

  /** shown with showDialogView rather than showModalView */
  dialog: false,

  events: {
    'prompt-submit': '_onPromptSubmit',
    'prompt-invalid': '_onPromptInvalid',
    'prompt-success': '_onPromptSuccess',
    'prompt-error': '_onPromptError',
    'prompt-cancel': 'onCancel',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  _userNavLockId: 'FormPromptModalUserNavLockId',

  /** The form element. */
  getForm: function () {
    return this.el.querySelector(this.tag);
  },

  onRender: function () {
    var form = this.getForm();
    form.dialog = !!this.dialog;
    this.setupForm(form);
  },

  /** Override: set the element's properties. */
  setupForm: function (form) {},

  onShow: function () {
    var nav = NavigationManager.getInstance();
    if (this.dialog) {
      // a dialog locks user-triggered actions: listen to the attempts
      this.listenTo(nav, EVENTS.user_attempt_cancel, this.onCancel);
      this.listenTo(nav, EVENTS.user_attempt_confirm, this.submit);
      var form = this.getForm();
      form.updateComplete.then(function () {
        form.focusFirstInput();
      });
    } else {
      this.listenTo(nav, EVENTS.user_triggered_confirm, this.submit);
    }
  },

  onDestroy: function () {
    NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(this._userNavLockId);
  },

  /** The player's confirm: the same as the submit button. */
  submit: function () {
    var form = this.getForm();
    if (form != null) form.submit();
  },

  getSubmitting: function () {
    var form = this.getForm();
    return form != null && form.submitting;
  },

  _onPromptSubmit: function (e) {
    var detail = e.originalEvent.detail;
    NavigationManager.getInstance().requestUserTriggeredNavigationLocked(this._userNavLockId);
    this.onSubmit(detail.values, detail.done, detail.fail);
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_confirm.audio, CONFIG.CONFIRM_SFX_PRIORITY);
  },

  /** Override: send `values`, then call `done(result)` or `fail(message)`. */
  onSubmit: function (values, done, fail) {
    done();
  },

  _onPromptInvalid: function () {
    audio_engine
      .current()
      .play_effect_for_interaction(RSX.sfx_ui_error.audio, CONFIG.ERROR_SFX_PRIORITY);
  },

  _onPromptSuccess: function (e) {
    this.onSuccessComplete(e.originalEvent.detail.result);
  },

  /** After the success panel: unlock, tell callers, and a dialog closes. */
  onSuccessComplete: function (result) {
    NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(this._userNavLockId);
    this.trigger('success');
    if (this.dialog) NavigationManager.getInstance().destroyDialogView();
  },

  _onPromptError: function (e) {
    NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(this._userNavLockId);
    this.trigger('error', e.originalEvent.detail.message);
  },

  onCancel: function () {
    if (this.dialog) {
      if (this.getSubmitting()) return;
      audio_engine
        .current()
        .play_effect_for_interaction(RSX.sfx_ui_cancel.audio, CONFIG.CANCEL_SFX_PRIORITY);
      NavigationManager.getInstance().destroyDialogView();
    } else {
      audio_engine
        .current()
        .play_effect_for_interaction(RSX.sfx_ui_cancel.audio, CONFIG.CANCEL_SFX_PRIORITY);
      NavigationManager.getInstance().destroyModalView();
    }
  },
});

/** The message a rejected Session call carries (onError wanted a string). */
FormPromptShell.errorMessage = function (e) {
  return e && (e.innerMessage || e.message);
};

module.exports = FormPromptShell;
