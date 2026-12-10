/*
 * <duelyst-change-portrait>: the change-avatar dialog from the profile
 * (issue #91; was views/item/change_portrait). Mounted by
 * shells/change_portrait_shell.ts. The markup is
 * templates/item/change_portrait.hbs's.
 *
 * `cosmetics` is the list the shell builds from the inventory (each icon's
 * SDK data plus `_canUse`, `_canPurchase` and any sale). A click on an icon
 * the player owns submits it (`prompt-submit` with `{ cosmeticId }`); on one
 * they can buy it dispatches `cosmetic-purchase` with `{ cosmeticId,
 * saleData }` and the shell runs the purchase.
 */
import { html, nothing } from 'lit';
import i18next from 'i18next';
// @ts-expect-error -- CommonJS module.exports, see docs/BACKBONE_REMOVAL_PLAN.md §3.4
import CONFIG from '@duelyst/common/config';
import RSX from '@duelyst/data/resources';
import { FormPrompt, standardTexts } from './form-prompt';

export const TAG = 'duelyst-change-portrait';

/** what the `imageForResourceScale` helper resolved */
export function imageForScale(path: unknown) {
  if (typeof path !== 'string') return '';
  return RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS);
}

/** The old view's purchase sale data, read the way it read the data-* attributes. */
function saleDataFor(cosmetic: any) {
  const saleData: Record<string, any> = {};
  const saleId = cosmetic.sale_id;
  const salePrice = cosmetic.sale_price;
  if (saleId != null && saleId !== '') saleData.saleId = saleId;
  if (salePrice != null && salePrice !== '' && !Number.isNaN(parseInt(salePrice, 10))) {
    saleData.salePrice = parseInt(salePrice, 10);
  }
  return saleData;
}

export class ChangePortrait extends FormPrompt {
  static properties = {
    ...FormPrompt.properties,
    cosmetics: { attribute: false },
  };

  declare cosmetics: any[];

  protected formClass = 'portrait-list';
  #cosmeticId: any = null;

  constructor() {
    super();
    this.cosmetics = [];
  }

  protected get texts() {
    return standardTexts(i18next.t('profile.avatar_update_success_msg'));
  }

  protected renderTitle() {
    return i18next.t('profile.change_avatar');
  }

  protected values() {
    return { cosmeticId: this.#cosmeticId };
  }

  updateValidState() {
    this.isValid = this.#cosmeticId != null;
  }

  #pick(cosmetic: any) {
    if (cosmetic._canPurchase) {
      this.dispatchEvent(
        new CustomEvent('cosmetic-purchase', {
          bubbles: true,
          detail: { cosmeticId: cosmetic.id, saleData: saleDataFor(cosmetic) },
        }),
      );
    } else if (cosmetic._canUse) {
      this.#cosmeticId = cosmetic.id;
      this.submit();
    }
  }

  protected renderForm() {
    return this.cosmetics.map((cosmetic) => {
      const state = cosmetic._canPurchase ? 'purchasable' : cosmetic._canUse ? '' : 'disabled';
      return html`<div class="portrait-container">
        <button
          class=${`portrait prompt-submit ${state}`}
          data-cosmetic-id=${cosmetic.id}
          data-sale-id=${cosmetic.sale_id ?? ''}
          data-sale-price=${cosmetic.sale_price ?? ''}
          @click=${() => this.#pick(cosmetic)}
        >
          <img src=${imageForScale(cosmetic.img)} />
          ${
            cosmetic._canPurchase
              ? html`<div class="locked-label">
                  <i class="fa fa-lock"></i>
                  ${i18next.t('profile.click_to_unlock')}
                </div>`
              : nothing
          }
        </button>
        ${
          cosmetic._canPurchase && cosmetic.sale_id
            ? html`<div class="sale-badge">
                <span>
                  ${i18next.t('profile.percent_off', { discount: cosmetic.sale_discount_percent })}</span
                >
              </div>`
            : nothing
        }
      </div>`;
    });
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ChangePortrait);
