/*
 * Marionette shell for <duelyst-change-username> (issue #91; was
 * views/item/change_username). A dialog: the profile and the settings menu
 * show it with `{ model: profile }` and listen for `success`.
 */

'use strict';

// side-effect require: registers <duelyst-change-username>
require('../components/forms/change-username');

var Session = require('../../session2');
var ProfileManager = require('../managers/profile_manager');
var FormPromptShell = require('./form_prompt_shell');

var ChangeUsernameShell = FormPromptShell.extend({
  id: 'app-change-username',
  tag: 'duelyst-change-username',
  dialog: true,

  template: function () {
    return '<duelyst-change-username></duelyst-change-username>';
  },

  setupForm: function (form) {
    form.usernameUpdatedAt = this.model != null ? this.model.get('username_updated_at') : null;
    form.currentUsername = ProfileManager.getInstance().profile.get('username');
  },

  onSubmit: function (values, done, fail) {
    Session.changeUsername(values.username)
      .then(done)
      .catch(function (e) {
        fail(FormPromptShell.errorMessage(e));
      });
  },
});

module.exports = ChangeUsernameShell;
