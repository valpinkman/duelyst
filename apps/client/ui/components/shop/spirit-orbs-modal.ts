// pragma PKGS: shop

/*
 * <duelyst-spirit-orbs-modal>: the spirit orbs modal the main menu's set promo
 * and the booster screen's buy button open (issue #105, was
 * views2/shop/shop_spirit_orbs_modal). Mounted by
 * shells/shop_spirit_orbs_modal_shell.ts, whose root keeps the old
 * `.shop-spirit-orbs-modal` class; this element is `display: contents`.
 *
 * It renders the old modal template with <duelyst-spirit-orbs> in the region
 * the layout used to fill, and binds the wallet footer: gold, the unopened
 * orb count and the premium currency follow the wallet model and the booster
 * pack collection live. The product properties pass straight through to
 * <duelyst-spirit-orbs>, whose events bubble out of this element unchanged.
 */
import { LitElement, html } from 'lit';
import i18next from 'i18next';
import { BackboneController } from '../backbone-controller';
import './spirit-orbs';
import type { OrbProductSet, Zodiac } from './spirit-orbs';

export const TAG = 'duelyst-spirit-orbs-modal';

export class SpiritOrbsModal extends LitElement {
  static properties = {
    wallet: { attribute: false },
    orbs: { attribute: false },
    productSets: { attribute: false },
    selected: { attribute: false },
    starterBundleHidden: { type: Boolean },
    linkOutLabel: { attribute: false },
    createZodiac: { attribute: false },
  };

  /** the wallet model: `gold_amount`, `premium_amount` */
  declare wallet: any;
  /** the unopened booster packs; the footer shows their count */
  declare orbs: any;
  declare productSets: OrbProductSet[];
  declare selected: string | null;
  declare starterBundleHidden: boolean;
  declare linkOutLabel: (name: string) => string | null;
  declare createZodiac: ((canvas: HTMLCanvasElement) => Zodiac) | null;

  constructor() {
    super();
    this.wallet = null;
    this.orbs = null;
    this.productSets = [];
    this.selected = null;
    this.starterBundleHidden = false;
    this.linkOutLabel = () => null;
    this.createZodiac = null;
    new BackboneController(this, () => this.wallet, 'change');
    new BackboneController(this, () => this.orbs, 'add remove');
  }

  // light DOM (§3.1): shop.scss and the modal styles keep applying
  createRenderRoot() {
    return this;
  }

  render() {
    const wallet = this.wallet;
    const gold = wallet ? wallet.get('gold_amount') : undefined;
    const premium = (wallet && wallet.get('premium_amount')) ?? 0;
    const orbCount = this.orbs ? this.orbs.length : 0;
    // The template wrote `<i class="fa …" />`: HTML has no self-closing <i>,
    // so the browser left it open around the count and the label, and both
    // render in the icon's font. Kept as the browser built it.
    return html`<div class="modal duelyst-modal">
      <div class="modal-dialog">
        <button type="button" class="btn btn-clean btn-user-cancel btn-cancel-primary"></button>
        <div class="modal-content">
          <div class="modal-header"></div>
          <div class="modal-body">
            <div class="shop-product-collection-region">
              <div class="shop-spirit-orbs-container">
                <duelyst-spirit-orbs
                  .productSets=${this.productSets}
                  .selected=${this.selected}
                  .wallet=${this.wallet}
                  .starterBundleHidden=${this.starterBundleHidden}
                  .linkOutLabel=${this.linkOutLabel}
                  .createZodiac=${this.createZodiac}
                ></duelyst-spirit-orbs>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <ul class="inventory-list">
              <li><span class="icon-gold"></span> <span class="gold-amount">${gold}</span></li>
              <li>
                <i class="fa fa-dot-circle-o">
                  <span class="spirit-orb-count">${orbCount}</span>
                  ${i18next.t('common.spirit_orb_plural')}
                </i>
              </li>
              <li class="premium-currency-amount">
                <i class="fa icon-premium">
                  <span class="premium-amount">${premium}</span>
                  ${i18next.t('common.currency_premium_emphasized_plural')}
                </i>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, SpiritOrbsModal);
