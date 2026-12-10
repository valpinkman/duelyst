/*
 * Marionette shell for <duelyst-registration> (issue #91; was
 * views/item/registration). A modal, opened from the login screen. It
 * registers the account, then logs it in once the success panel has shown;
 * with reCAPTCHA on, it loads Google's script and renders the widget into
 * the element's #recaptcha, as the old view did.
 */

'use strict';

// side-effect require: registers <duelyst-registration>
require('../components/forms/registration');

var Analytics = require('@duelyst/common/analytics');
var Session = require('../../session2');
var NavigationManager = require('../managers/navigation_manager');
var FormPromptShell = require('./form_prompt_shell');

var RegistrationShell = FormPromptShell.extend({
  id: 'app-registration',
  tag: 'duelyst-registration',

  template: function () {
    return '<duelyst-registration></duelyst-registration>';
  },

  _userNavLockId: 'RegistrationUserNavLockId',

  setupForm: function (form) {
    form.inviteCodesActive = !!process.env.INVITE_CODES_ACTIVE;
    form.recaptchaActive = !!process.env.RECAPTCHA_ACTIVE;
    form.checkUsername = function (username) {
      return Session.isUsernameAvailable(username);
    };
    if (process.env.RECAPTCHA_ACTIVE) {
      form.updateComplete.then(function () {
        $.getScript(
          'https://www.google.com/recaptcha/api.js?onload=onRecaptchaReady&render=explicit',
        );
        window.onRecaptchaReady = function () {
          grecaptcha.render('recaptcha', {
            sitekey: process.env.RECAPTCHA_SITE_KEY,
            theme: 'dark',
          });
        };
      });
    }
  },

  onShow: function () {
    FormPromptShell.prototype.onShow.apply(this, arguments);
    Analytics.page('Registration', { path: '/#registration' });
  },

  onSubmit: function (values, done, fail) {
    Session.register({
      username: values.username,
      password: values.password,
      keycode: values.inviteCode.length > 0 ? values.inviteCode : undefined,
      friend_referral_code:
        values.friendReferralCode.length > 0 ? values.friendReferralCode : undefined,
      captcha: $('#g-recaptcha-response').val(),
    })
      .then(done)
      .catch(function (e) {
        fail(FormPromptShell.errorMessage(e));
      });
  },

  onSuccessComplete: function (registration) {
    FormPromptShell.prototype.onSuccessComplete.apply(this, arguments);

    // lockdown user triggered navigation while we login
    NavigationManager.getInstance().requestUserTriggeredNavigationLocked(this._userNavLockId);
    Session.login(registration.username, registration.password).finally(
      function () {
        NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(this._userNavLockId);
      }.bind(this),
    );
  },
});

module.exports = RegistrationShell;
