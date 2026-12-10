/*
 * <duelyst-registration>: the create-an-account modal on the login screen
 * (issue #91; was views/item/registration). Mounted by
 * shells/registration_shell.ts, which registers the account, logs it in,
 * checks name availability and renders the reCAPTCHA. The markup is
 * templates/item/registration.hbs's.
 *
 * Properties: `inviteCodesActive` and `recaptchaActive` (build flags), and
 * `checkUsername(name)`, a promise of whether the name is free: the check
 * never blocks submitting, it only flags the field.
 */
import { html, nothing } from 'lit';
import validator from 'validator';
import i18next from 'i18next';
import { FormPrompt, standardTexts } from './form-prompt';

export const TAG = 'duelyst-registration';

export class Registration extends FormPrompt {
  static properties = {
    ...FormPrompt.properties,
    inviteCodesActive: { type: Boolean },
    recaptchaActive: { type: Boolean },
    checkUsername: { attribute: false },
    showReferral: { state: true },
  };

  declare inviteCodesActive: boolean;
  declare recaptchaActive: boolean;
  declare checkUsername: ((username: string) => Promise<boolean>) | null;
  declare showReferral: boolean;

  #modified = { username: false, password: false, passwordConfirm: false, inviteCode: false };
  #usernameUnavailable = false;

  constructor() {
    super();
    this.isValid = false;
    this.inviteCodesActive = false;
    this.recaptchaActive = false;
    this.checkUsername = null;
    this.showReferral = false;
  }

  protected get texts() {
    return standardTexts(i18next.t('registration.registration_success_message'));
  }

  protected renderTitle() {
    return i18next.t('registration.registration_title');
  }

  protected onFieldInput(field: string | null) {
    if (field === 'username') {
      this.#modified.username = true;
      this.#usernameUnavailable = false;
    } else if (field === 'password') this.#modified.password = true;
    else if (field === 'password-confirm') this.#modified.passwordConfirm = true;
    else if (field === 'invite-code') this.#modified.inviteCode = true;
  }

  protected values() {
    return {
      username: this.inputValue('username').trim(),
      password: this.inputValue('password').trim(),
      inviteCode: this.inputValue('invite-code').trim(),
      friendReferralCode: this.inputValue('friend-referral-code').trim(),
    };
  }

  updateValidState() {
    const t = (key: string) => i18next.t(`registration.${key}`);
    const username = this.inputValue('username');
    const password = this.inputValue('password');
    const passwordConfirm = this.inputValue('password-confirm');
    const inviteCode = this.inputValue('invite-code');
    let isValid = true;

    if (isValid && this.#modified.username && !this.#usernameUnavailable) {
      if (!validator.isLength(username, 3, 18) || !validator.isAlphanumeric(username)) {
        this.invalid('username', t('registration_validation_username_instructions'));
        isValid = false;
      } else {
        this.valid('username');
        // flag a taken name, but do not block registration on it
        this.checkUsername?.(username).then((available) => {
          if (!available) {
            this.#usernameUnavailable = true;
            this.invalid('username', t('registration_validation_username_exists'));
          }
        });
      }
    }

    if (isValid && this.#modified.password && !validator.isLength(password, 8)) {
      this.invalid('password', t('registration_validation_password_instructions'));
      isValid = false;
    } else if (
      isValid &&
      this.#modified.passwordConfirm &&
      !validator.equals(password, passwordConfirm)
    ) {
      this.invalid('password-confirm', t('registration_validation_passwords_dont_match'));
      isValid = false;
    } else {
      this.valid('password');
      this.valid('password-confirm');
    }

    if (isValid && this.#modified.inviteCode && !validator.isLength(inviteCode, 8)) {
      this.invalid('invite-code', t('registration_validation_invite_code_invalid'));
      isValid = false;
    } else {
      this.valid('invite-code');
    }

    isValid =
      isValid &&
      this.#modified.username &&
      this.#modified.password &&
      this.#modified.passwordConfirm;
    if (this.inviteCodesActive) isValid = isValid && this.#modified.inviteCode;
    this.isValid = isValid;
  }

  protected onErrorComplete(message: string) {
    if (/username/i.test(message)) this.invalid('username', message);
    else if (/password/i.test(message)) this.invalid('password', message);
    else if (/invite/i.test(message)) this.invalid('invite-code', message);
  }

  #input(cls: string, type: string, placeholder: string) {
    return html`<input
        type=${type}
        class=${`form-control ${cls}`}
        required
        placeholder=${placeholder}
        @input=${this.onControlInput}
        @blur=${this.onControlBlur}
      />${this.tip(cls)}`;
  }

  protected renderForm() {
    const t = (key: string) => i18next.t(`registration.${key}`);
    return html`<div class=${this.group('', 'username')}>
        <label>${t('registration_username_label')}</label>
        ${this.#input('username', 'text', t('registration_username_label'))}
      </div>
      <div class=${this.group('', 'password', 'password-confirm')}>
        <label>${t('registration_password_label')}</label>
        ${this.#input('password', 'password', t('registration_password_label'))}
        ${this.#input('password-confirm', 'password', t('registration_password_confirmation_label'))}
      </div>
      <div class=${this.group(this.inviteCodesActive ? '' : 'hide', 'invite-code')}>
        <label>${t('registration_invite_code_label')}</label>
        ${this.#input('invite-code', 'text', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx')}
      </div>
      <div
        id="formGroupFriendReferralButton"
        class=${this.group(this.showReferral ? 'hide' : '', 'show-referral')}
      >
        <button
          id="show_friend_referral_code_button"
          tabindex="-1"
          @click=${() => {
            this.showReferral = true;
          }}
        >
          ${t('registration_show_referral_button_label')}
        </button>
      </div>
      <div
        id="formGroupFriendReferralInput"
        class=${this.group(this.showReferral ? '' : 'hide', 'friend-referral-code')}
      >
        <label>${t('registration_referral_field_label')}</label>
        ${this.#input('friend-referral-code', 'text', t('registration_referral_field_placeholder'))}
      </div>
      ${
        this.recaptchaActive
          ? html`<div class="form-group"><div id="recaptcha"></div></div>`
          : nothing
      }
      <div class="form-control-buttons">
        <button class="btn btn-clean btn-clean-confirm prompt-submit" @click=${this.onSubmitClick}>
          ${t('registration_submit_button_label')}
        </button>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, Registration);
