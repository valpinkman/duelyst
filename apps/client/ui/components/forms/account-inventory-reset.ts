/*
 * <duelyst-account-inventory-reset>: the collection soft-reset modal from
 * the settings menu (issue #91; was views/item/account_inventory_reset_modal).
 * Mounted by shells/account_inventory_reset_shell.ts, which posts the
 * password. The markup and its English-only text are
 * templates/item/account_inventory_reset_modal.hbs's, typo included.
 */
import { html } from 'lit';
import validator from 'validator';
import { FormPrompt } from './form-prompt';

export const TAG = 'duelyst-account-inventory-reset';

export class AccountInventoryReset extends FormPrompt {
  #modified = false;

  constructor() {
    super();
    this.isValid = false;
  }

  protected get texts() {
    return {
      submittedTitle: 'One moment...',
      successTitle: 'SUCCESS!',
      successMessage: 'Your Collection Soft Reset is done...',
      errorTitle: 'Uh-oh!',
    };
  }

  protected renderTitle() {
    return 'Collection Soft Reset';
  }

  protected onFieldInput(field: string | null) {
    if (field === 'password') this.#modified = true;
  }

  protected values() {
    return { password: this.inputValue('password') };
  }

  updateValidState() {
    const password = this.inputValue('password');
    let isValid = true;
    if (this.#modified && !validator.isLength(password, 6)) {
      this.invalid('password', 'Minimum 6 characters');
      isValid = false;
    } else {
      this.valid('password');
    }
    this.isValid = isValid && this.#modified;
  }

  protected onErrorComplete(message: string) {
    if (/password/i.test(message)) this.invalid('password', message);
  }

  protected renderForm() {
    return html`<h1>WARNING: This process CANNOT be reveresed.</h1>
      <ul>
        <li>Get back all Spirit Orbs you've ever purchased or opened.</li>
        <li>
          Any cards you received from Achievements, Gauntlet, and Season Rewards will remain in your
          inventory.
        </li>
        <li>Any other in your collection will be removed.</li>
        <li>Your gold is unaffected.</li>
        <li>Your account profile and stats are unaffected.</li>
        <li>Crafting Spirit is set to 0.</li>
      </ul>
      <div class=${this.group('', 'password')}>
        <label>Enter Password:</label>
        <input
          type="password"
          class="form-control password"
          required
          placeholder="Password"
          @input=${this.onControlInput}
          @blur=${this.onControlBlur}
        />${this.tip('password')}
      </div>
      <div class="form-control-buttons">
        <button class="btn btn-clean btn-clean-cancel btn-user-cancel">Cancel</button>
        <button class="btn btn-clean btn-clean-confirm prompt-submit" @click=${this.onSubmitClick}>
          Confirm
        </button>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, AccountInventoryReset);
