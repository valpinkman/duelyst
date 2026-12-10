/*
 * <duelyst-change-username>: the change-username dialog (issue #91; was
 * views/item/change_username). Mounted by shells/change_username_shell.ts,
 * which submits the name. The markup is templates/item/change_username.hbs's.
 *
 * Properties: `usernameUpdatedAt` (when the player last changed it: once a
 * month, the first time free, then 100 gold) and `currentUsername` (a new
 * name must differ).
 */
import { html } from 'lit';
import validator from 'validator';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import i18next from 'i18next';
import moment from 'moment';
import { FormPrompt, standardTexts } from './form-prompt';

export const TAG = 'duelyst-change-username';

export class ChangeUsername extends FormPrompt {
  static properties = {
    ...FormPrompt.properties,
    usernameUpdatedAt: { attribute: false },
    currentUsername: { attribute: false },
  };

  declare usernameUpdatedAt: number | null;
  declare currentUsername: string | null;

  #modified = false;

  constructor() {
    super();
    this.usernameUpdatedAt = null;
    this.currentUsername = null;
  }

  get canChangeThisMonth() {
    const then = moment(this.usernameUpdatedAt || 0);
    return moment.duration(moment().utc().diff(then)).asMonths() >= 1.0;
  }

  get canChangeForFree() {
    return !this.usernameUpdatedAt;
  }

  protected get texts() {
    return standardTexts(i18next.t('common.change_username_success'));
  }

  protected renderTitle() {
    return i18next.t('profile.change_username_title');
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
      } else if (username === this.currentUsername) {
        this.invalid('username', 'Username must be different');
        isValid = false;
      } else {
        this.valid('username');
      }
    }
    this.isValid = isValid && this.#modified;
  }

  protected renderForm() {
    if (!this.canChangeThisMonth) {
      return html`<div class="form-group">
          <p>${i18next.t('profile.change_username_max_per_month_error')}</p>
        </div>
        <div style="text-align: center; margin-top:20px;">
          <button class="btn btn-clean btn-clean-cancel prompt-cancel" @click=${this.onCancelClick}>
            OK
          </button>
        </div>`;
    }
    const free = this.canChangeForFree;
    return html`<div class="form-group">
        <p>
          ${unsafeHTML(
            i18next.t(
              free ? 'profile.change_username_free_message' : 'profile.change_username_message',
            ),
          )}
        </p>
      </div>
      <div class=${this.group('', 'username')}>
        <input
          type="text"
          class="form-control username"
          required
          placeholder=${i18next.t('profile.username_placeholder')}
          @input=${this.onControlInput}
          @blur=${this.onControlBlur}
        />${this.tip('username')}
      </div>
      <div class="form-control-buttons">
        ${
          free
            ? html`<button
                class="btn btn-clean btn-clean-confirm prompt-submit"
                @click=${this.onSubmitClick}
              >
                Change
              </button>`
            : html`<button
                class="btn btn-clean btn-clean-secondary prompt-submit"
                @click=${this.onSubmitClick}
              >
                <span class="icon-gold">100</span>
                <span class="text-gold">${i18next.t('common.currency_gold')}</span>
              </button>`
        }
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ChangeUsername);
