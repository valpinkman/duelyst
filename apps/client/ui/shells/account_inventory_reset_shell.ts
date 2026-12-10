/*
 * Marionette shell for <duelyst-account-inventory-reset> (issue #91; was
 * views/item/account_inventory_reset_modal). A modal, opened from the
 * settings menu.
 */

'use strict';

// side-effect require: registers <duelyst-account-inventory-reset>
require('../components/forms/account-inventory-reset');

var { requestJson } = require('@duelyst/common/request');
var FormPromptShell = require('./form_prompt_shell');

var AccountInventoryResetShell = FormPromptShell.extend({
  id: 'app-account-wipe',
  tag: 'duelyst-account-inventory-reset',

  template: function () {
    return '<duelyst-account-inventory-reset></duelyst-account-inventory-reset>';
  },

  _userNavLockId: 'AccountWipeUserNavLockId',

  onSubmit: function (values, done, fail) {
    Promise.resolve(
      requestJson({
        url: process.env.API_URL + '/api/me/inventory/card_collection/soft_wipe',
        type: 'POST',
        data: JSON.stringify({ password: values.password }),
        contentType: 'application/json',
        dataType: 'json',
      }),
    )
      .then(done)
      .catch(function (response) {
        var message;
        if (response && response.responseJSON) message = response.responseJSON.message;
        fail(message || 'unknown error');
      });
  },
});

module.exports = AccountInventoryResetShell;
