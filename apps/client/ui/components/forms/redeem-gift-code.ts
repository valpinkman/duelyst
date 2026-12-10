/*
 * <duelyst-redeem-gift-code>: the redeem-a-gift-code modal (issue #91; was
 * views/item/redeem_gift_code_modal), opened from the buddy list, the shop
 * and the settings menu. Mounted by shells/redeem_gift_code_shell.ts, which
 * posts the code. The markup is templates/item/redeem_gift_code_modal.hbs's.
 * A failed code flags the field with the server's message once the error
 * panel has shown.
 */
import { html } from 'lit';
import validator from 'validator';
import i18next from 'i18next';
import { FormPrompt, standardTexts } from './form-prompt';

export const TAG = 'duelyst-redeem-gift-code';

export class RedeemGiftCode extends FormPrompt {
  #modified = false;

  constructor() {
    super();
    this.isValid = false;
  }

  protected get texts() {
    return standardTexts(i18next.t('gift_code_modal.redeem_success_message'));
  }

  protected renderTitle() {
    return i18next.t('gift_code_modal.redeem_gift_code_title');
  }

  protected onFieldInput(field: string | null) {
    if (field === 'gift-code') this.#modified = true;
  }

  protected values() {
    return { giftCode: this.inputValue('gift-code') };
  }

  updateValidState() {
    const giftCode = this.inputValue('gift-code');
    let isValid = true;
    if (this.#modified && !validator.isLength(giftCode, 3)) {
      this.invalid('gift-code', i18next.t('redeem_gift_code_modal.min_char_requirement_error'));
      isValid = false;
    } else {
      this.valid('gift-code');
    }
    this.isValid = isValid && this.#modified;
  }

  protected onErrorComplete(message: string) {
    this.invalid('gift-code', message);
  }

  protected renderForm() {
    return html`<div class=${this.group('', 'gift-code')}>
        <label>${i18next.t('gift_code_modal.redeem_gift_code_title')}</label>
        <input
          type="text"
          class="form-control gift-code"
          required
          placeholder=${i18next.t('gift_code_modal.gift_code_default')}
          @input=${this.onControlInput}
          @blur=${this.onControlBlur}
        />${this.tip('gift-code')}
      </div>
      <div class="form-control-buttons">
        <button class="btn btn-clean btn-clean-cancel btn-user-cancel">
          ${i18next.t('common.default_confirm_dialog_button_cancel_label')}
        </button>
        <button class="btn btn-clean btn-clean-confirm prompt-submit" @click=${this.onSubmitClick}>
          ${i18next.t('common.confirm_button_label')}
        </button>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, RedeemGiftCode);
