/*
 * Marionette shell for <duelyst-select-username> (issue #91; was
 * views/item/select_username). A dialog the player cannot cancel: the app
 * shows it after login when the account has no username yet, and refreshes
 * the token on `success`.
 */

'use strict';

// side-effect require: registers <duelyst-select-username>
require('../components/forms/select-username');

var Session = require('../../session2');
var FormPromptShell = require('./form_prompt_shell');

var SelectUsernameShell = FormPromptShell.extend({
  id: 'app-change-username',
  tag: 'duelyst-select-username',
  dialog: true,

  template: function () {
    return '<duelyst-select-username></duelyst-select-username>';
  },

  onSubmit: function (values, done, fail) {
    Session.changeUsername(values.username)
      .then(done)
      .catch(function (e) {
        fail(FormPromptShell.errorMessage(e));
      });
  },

  // the player has to pick a name: nothing cancels this one
  onCancel: function () {},
});

module.exports = SelectUsernameShell;
