// pragma PKGS: shop

/*
 * <duelyst-spirit-orbs>: the spirit orb products of the shop, one tab per card
 * set, with the "view cards in set" link-out above them (issue #105, was
 * views2/shop/shop_spirit_orbs_collection_view). Two screens show it:
 * <duelyst-spirit-orbs-modal> (the orbs modal) and, through
 * shells/shop_spirit_orbs_collection_shell.ts, the shop's spirit orbs category.
 *
 * Properties in, events out (docs/BACKBONE_REMOVAL_PLAN.md §3.4): the host
 * computes the product sets from the shop data and the managers, and this
 * element never imports a manager. It binds the wallet model, because a
 * product the wallet cannot afford greys out as soon as the gold drops. User
 * actions leave as bubbling DOM events:
 *
 *   orbs-tab-select  detail { name, changed }  every click on a tab
 *   product-select   detail { sku }            a product's buy button
 *   card-set-link-out detail { name }          the link-out button
 *
 * The markup is the old template's, rendered inside a `.shop-spirit-orbs-
 * container` the host provides; this element is `display: contents`
 * (views2/shop/styles/shop.scss).
 */
import { LitElement, html } from 'lit';
import i18next from 'i18next';
// CommonJS module.exports: tsc sees no default export, the bundler and vitest
// both hand a default import its module.exports (§3.4)
// @ts-expect-error -- CommonJS module.exports, see above
import CONFIG from '@duelyst/common/config';
import RSX from '@duelyst/data/resources';
import { BackboneController } from '../backbone-controller';

export const TAG = 'duelyst-spirit-orbs';

/** One pack product as the old serializeModel() prepared it. */
export interface OrbProduct {
  sku: string;
  localized_name: string;
  icon_image_resource_name?: string;
  qty?: number;
  card_set?: number;
  /** a premium price; no pack has one since 1.97.5, gold is the norm */
  price?: number;
  gold?: number;
  set_is_complete?: boolean;
}

/** One tab: a card set and its products, in the old serializeModel() shape. */
export interface OrbProductSet {
  name: string;
  title: string;
  cardSetId: number;
  packProducts: OrbProduct[];
}

/** What the old view drove on the link-out button's canvas (models/zodiac_symbol). */
export interface Zodiac {
  draw(): void;
  startDrawing(): void;
  stopDrawing(): void;
  generateStartPoints(): void;
  generateDestinationPoints(): void;
}

/** what the imageForResourceScale (imageForResourceName x) helpers resolved */
export function productIcon(resourceName: unknown) {
  if (typeof resourceName !== 'string') return '';
  const resource = (RSX as any)[resourceName];
  const path = (resource && resource.img) || '';
  return RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS);
}

export class SpiritOrbs extends LitElement {
  static properties = {
    productSets: { attribute: false },
    selected: { attribute: false },
    wallet: { attribute: false },
    starterBundleHidden: { type: Boolean },
    linkOutLabel: { attribute: false },
    createZodiac: { attribute: false },
    linkOutShown: { state: true },
  };

  declare productSets: OrbProductSet[];
  /** the selected tab's name (a card set's devName) */
  declare selected: string | null;
  /** the wallet model; reads `gold_amount` */
  declare wallet: any;
  /** hidden once the starter bundle has been bought, as the old view did */
  declare starterBundleHidden: boolean;
  /** the link-out label for a tab, or null when its set has no page */
  declare linkOutLabel: (name: string) => string | null;
  /** builds the zodiac drawing for the link-out canvas */
  declare createZodiac: ((canvas: HTMLCanvasElement) => Zodiac) | null;
  declare linkOutShown: boolean;

  // the old view greyed out an unaffordable product and never undid it
  #unaffordable = new Set<string>();
  #label = '';
  #shownFor: string | null | undefined = undefined;
  #linkOutTimer: ReturnType<typeof setTimeout> | null = null;
  #zodiacs: Zodiac[] = [];

  constructor() {
    super();
    this.productSets = [];
    this.selected = null;
    this.wallet = null;
    this.starterBundleHidden = false;
    this.linkOutLabel = () => null;
    this.createZodiac = null;
    // the template's button had no `hide` until the first tab was selected
    this.linkOutShown = true;
    new BackboneController(this, () => this.wallet, 'change');
  }

  // light DOM (§3.1): shop.scss keeps applying
  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#clearLinkOutTimer();
    for (const zodiac of this.#zodiacs) zodiac.stopDrawing();
  }

  protected willUpdate() {
    const gold = this.wallet ? this.wallet.get('gold_amount') : undefined;
    for (const set of this.productSets || []) {
      for (const product of set.packProducts) {
        if (!product.price && gold < (product.gold as number)) this.#unaffordable.add(product.sku);
      }
    }
    if (this.selected !== this.#shownFor) this.#selectionChanged();
  }

  protected updated() {
    if (this.#zodiacs.length === 0 && this.createZodiac != null) {
      for (const canvas of this.querySelectorAll<HTMLCanvasElement>('.zodiac-symbol-canvas')) {
        const zodiac = this.createZodiac(canvas);
        // always draw once
        zodiac.draw();
        this.#zodiacs.push(zodiac);
      }
    }
  }

  /** The old setSubCategory(): hide the link-out, relabel it, show it a tick later. */
  #selectionChanged() {
    this.#shownFor = this.selected;
    this.#clearLinkOutTimer();
    this.linkOutShown = false;
    const label = this.selected != null ? this.linkOutLabel(this.selected) : null;
    if (label == null) return;
    this.#label = label;
    this.#linkOutTimer = setTimeout(() => {
      this.#linkOutTimer = null;
      for (const zodiac of this.#zodiacs) {
        zodiac.generateStartPoints();
        zodiac.generateDestinationPoints();
        zodiac.draw();
      }
      this.linkOutShown = true;
    }, 0);
  }

  #clearLinkOutTimer() {
    if (this.#linkOutTimer != null) clearTimeout(this.#linkOutTimer);
    this.#linkOutTimer = null;
  }

  #emit(name: string, detail: Record<string, unknown>) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }

  #onTab(name: string) {
    const changed = name !== this.selected;
    if (changed) this.selected = name;
    this.#emit('orbs-tab-select', { name, changed });
  }

  #renderProduct(p: OrbProduct) {
    const disabled = p.set_is_complete || this.#unaffordable.has(p.sku) ? ' disabled' : '';
    const hidden = p.sku === 'STARTERBUNDLE_201604' && this.starterBundleHidden;
    const icon = html`<div
      class="product-icon ${p.sku}"
      style="background-image: url(${productIcon(p.icon_image_resource_name)})"
    ></div>`;
    if (p.price) {
      return html`<li class="product-for-premium ${p.sku}" style=${hidden ? 'display: none;' : ''}>
        <h2>${p.localized_name}</h2>
        ${icon}
        <button
          data-product-sku=${p.sku}
          data-orb-count=${p.qty ?? ''}
          data-card-set=${p.card_set ?? ''}
          data-price=${p.price}
          type="button"
          class="btn btn-clean btn-clean-secondary btn-buy${disabled}"
          @click=${() => this.#emit('product-select', { sku: p.sku })}
        >
          <span class="icon-premium">${p.price}</span>
          ${i18next.t('common.currency_premium_plural')}
        </button>
      </li>`;
    }
    return html`<li class="product-for-gold ${p.sku}" style=${hidden ? 'display: none;' : ''}>
      <h2>${p.localized_name}</h2>
      ${icon}
      <button
        data-product-sku=${p.sku}
        data-orb-count=${p.qty ?? ''}
        data-card-set=${p.card_set ?? ''}
        data-gold=${p.gold ?? ''}
        type="button"
        class="btn btn-clean btn-clean-secondary btn-buy${disabled}"
        @click=${() => this.#emit('product-select', { sku: p.sku })}
      >
        <span class="icon-gold">${p.gold}</span> ${i18next.t('common.currency_gold')}
      </button>
    </li>`;
  }

  render() {
    const sets = this.productSets || [];
    const zodiacs = this.#zodiacs;
    return html`<ul class="sub-category-menu nav nav-tabs">
        ${sets.map(
          (set) =>
            html`<li
              role="select"
              data-value=${set.name}
              class="${set.name}${set.name === this.selected ? ' active' : ''}"
              @click=${() => this.#onTab(set.name)}
            >
              <a>${set.title}</a>
            </li>`,
        )}
      </ul>
      <div class="tab-body">
        <div class="card-set-link-out-region">
          <button
            class="btn card-set-link-out-btn${this.linkOutShown ? '' : ' hide'}"
            @click=${() => this.#emit('card-set-link-out', { name: this.selected })}
            @mouseover=${() => zodiacs.forEach((z) => z.startDrawing())}
            @mouseout=${() => zodiacs.forEach((z) => z.stopDrawing())}
          >
            <canvas class="zodiac-symbol-canvas"></canvas>
            <span class="card-set-link-out-label">${this.#label}</span>
          </button>
        </div>
        ${sets.map(
          (set) =>
            html`<div
              class="shop-spirit-orbs ${set.name}${set.name === this.selected ? '' : ' hide'}"
            >
              <ul class="spirit-orb-product-list">
                ${set.packProducts.map((p) => this.#renderProduct(p))}
              </ul>
            </div>`,
        )}
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, SpiritOrbs);
