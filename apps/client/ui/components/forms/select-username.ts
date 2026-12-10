/*
 * <duelyst-select-username>: the username prompt a new player cannot dismiss
 * (issue #91; was views/item/select_username). Mounted by
 * shells/select_username_shell.ts. The markup is
 * templates/item/select_username.hbs's: no close button, and its panel
 * titles end in "." and "!".
 */
import { html } from 'lit';
import validator from 'validator';
import i18next from 'i18next';
import { FormPrompt } from './form-prompt';

export const TAG = 'duelyst-select-username';

export class SelectUsername extends FormPrompt {
  protected hasCloseButton = false;

  #modified = false;

  protected get texts() {
    return {
      submittedTitle: `${i18next.t('common.loading_dialog_one_moment_label')}.`,
      successTitle: `${i18next.t('common.success_title')}!`,
      successMessage: i18next.t('login.username_set_success'),
      errorTitle: i18next.t('common.error_occurred_title'),
    };
  }

  protected renderTitle() {
    return i18next.t('login.select_username');
  }

  protected onFieldInput(field: string | null) {
    if (field === 'username') this.#modified = true;
  }

  protected values() {
    return { username: this.inputValue('username') };
  }

  updateValidState() {
    const username = this.inputValue('username');
    let isValid = true;
    if (this.#modified) {
      if (!validator.isLength(username, 3, 18) || !validator.isAlphanumeric(username)) {
        this.invalid('username', '3 to 18 alphanumeric characters');
        isValid = false;
      } else {
        this.valid('username');
      }
    }
    this.isValid = isValid && this.#modified;
  }

  protected renderForm() {
    return html`<div class="form-group"></div>
      <div class=${this.group('', 'username')}>
        <input
          type="text"
          class="form-control username"
          required
          placeholder=${i18next.t('login.username')}
          @input=${this.onControlInput}
          @blur=${this.onControlBlur}
        />${this.tip('username')}
      </div>
      <div class="form-control-buttons">
        <button class="btn btn-clean btn-clean-confirm prompt-submit" @click=${this.onSubmitClick}>
          ${i18next.t('login.play_duelyst_btn')}
        </button>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, SelectUsername);
