/*
 * Marionette shell for <duelyst-redeem-gift-code> (issue #91; was
 * views/item/redeem_gift_code_modal). A modal, opened from the buddy list,
 * the shop and the settings menu.
 */

'use strict';

// side-effect require: registers <duelyst-redeem-gift-code>
require('../components/forms/redeem-gift-code');

var i18next = require('i18next');
var { requestJson } = require('@duelyst/common/request');
var FormPromptShell = require('./form_prompt_shell');

var RedeemGiftCodeShell = FormPromptShell.extend({
  id: 'app-redeem-gift-code',
  tag: 'duelyst-redeem-gift-code',

  template: function () {
    return '<duelyst-redeem-gift-code></duelyst-redeem-gift-code>';
  },

  // the old view's own lock id (shared with the collection reset, as it was)
  _userNavLockId: 'AccountWipeUserNavLockId',

  onSubmit: function (values, done, fail) {
    Promise.resolve(
      requestJson({
        url: process.env.API_URL + '/api/me/gift_codes',
        type: 'POST',
        data: JSON.stringify({ gift_code: values.giftCode }),
        contentType: 'application/json',
        dataType: 'json',
      }),
    )
      .then(done)
      .catch(function (response) {
        fail(
          (response &&
            response.responseJSON &&
            (response.responseJSON.message || response.responseJSON.error)) ||
            i18next.t('redeem_gift_code_modal.failed_to_redeem_error'),
        );
      });
  },
});

module.exports = RedeemGiftCodeShell;
