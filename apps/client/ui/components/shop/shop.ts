// pragma PKGS: shop

/*
 * <duelyst-shop>: the shop screen (issue #107, was views2/shop/shop_layout with
 * its product region's views: shop_product_collection_view,
 * shop_product_view and shop_specials_view). Mounted by shells/shop_shell.ts,
 * whose root keeps the old `.shop-layout` class; this element is
 * `display: contents` (views2/shop/styles/shop.scss).
 *
 * The sidebar lists the categories and the wallet; the product region shows
 * the selected category: the product grid (cosmetics, bundles, sales) with its
 * sub-category tabs and search, the earned specials, or <duelyst-spirit-orbs>
 * (#105) for the spirit orbs.
 *
 * Properties in, events out (docs/BACKBONE_REMOVAL_PLAN.md §3.4): the shell
 * reads the managers into plain product lists; this element filters and
 * renders them, and binds the wallet, the unopened orbs, the cosmetics (a
 * product turns "owned" the moment its cosmetic arrives) and the specials.
 * User actions leave as bubbling DOM events:
 *
 *   shop-category-select     detail { category }       a sidebar category
 *   shop-subcategory-select  detail { name }           every click on a grid tab
 *   shop-product-select      detail { product, saleId, salePrice }
 *                                                      a grid product not owned yet;
 *                                                      the sale values as the old
 *                                                      data attributes held them
 *   shop-special-select      detail { sku }            a special's buy button
 *   redeem-gift-code         detail {}                 the gift code button
 *   shop-region-change       detail {}                 after every render, once the
 *                                                      region's content is in the
 *                                                      DOM: the shell re-measures
 *                                                      its overlay scrollbars
 *
 * The orbs element's own events (#105) bubble out unchanged.
 *
 * The product region is rendered as UtilsUI.overlayScrollbars left it after
 * Marionette showed a view there: `.scrollable`, the content wrapped in
 * `.scrollable-inner`, the two bars after it. It is keyed by category, so a
 * category gets a fresh region (scrolled to the top, its measurements reset)
 * as it did when the old region emptied itself for the next view; the shell's
 * overlayScrollbars call then finds the wrapper and only sizes it.
 */
import { LitElement, html, nothing } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import i18next from 'i18next';
// CommonJS module.exports: tsc sees no default export, the bundler and vitest
// both hand a default import its module.exports (§3.4)
// @ts-expect-error -- CommonJS module.exports, see above
import CONFIG from '@duelyst/common/config';
import RSX from '@duelyst/data/resources';
import { BackboneController } from '../backbone-controller';
import './spirit-orbs';
import type { OrbProductSet, Zodiac } from './spirit-orbs';

export const TAG = 'duelyst-shop';

/** how long the search field waits after a key before it filters, in ms */
export const SEARCH_DELAY = 500;

/** the sub-category tab that shows every product */
export const ALL = 'all';

/** A product of the grid, shaped by the shell. */
export interface ShopProduct {
  /** the product data as the shop holds it; handed back on select */
  source: Record<string, any>;
  /** what the old item view rendered: the source with its sale and spirit cost applied */
  view: Record<string, any>;
  /** the product art, resolved for the screen's scale */
  iconUrl: string;
  /** the source rarity's name, which the search matches, or '' */
  rarityName: string;
  /** the view rarity's name and colour for the rarity line */
  viewRarityName?: string;
  viewRarityHex?: string;
}

/** A sub-category tab of the grid. */
export interface ShopSubCategory {
  title: string;
  localized_title: string;
}

/** one sidebar category: its value, its art, its locale key */
const CATEGORIES: [string, string, string][] = [
  ['specials', 'resources/shop/menu_icon_bundles.png', 'shop.category_specials_name'],
  ['sales', 'resources/ui/icon_premium.png', 'shop.category_sales_name'],
  ['spirit-orbs', 'resources/shop/menu_icon_orbs.png', 'shop.category_spirit_orbs_name'],
  ['emotes', 'resources/shop/menu_icon_emotes.png', 'shop.category_emotes_name'],
  [
    'profile-icons',
    'resources/shop/menu_icon_profile_icons.png',
    'shop.category_profile_icons_name',
  ],
  ['card-backs', 'resources/shop/menu_icon_card_backs.png', 'shop.category_card_backs_name'],
  ['card-skins', 'resources/shop/menu_icon_skins.png', 'shop.category_general_skins_name'],
  ['battle-maps', 'resources/shop/menu_icon_battlemaps.png', 'shop.category_battle_maps_name'],
  ['bundles', 'resources/shop/menu_icon_bundles.png', 'shop.category_bundles_name'],
];

/** the imageForResourceScale helper */
function scaled(path: string) {
  return RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS);
}

/**
 * the formatPremiumCurrency helper: our own locale string around the value,
 * which it concatenated as is (a bundle with no price read "undefined", #109)
 */
function premiumPrice(value: unknown) {
  return html`<strong>${String(value)}</strong>${label('common.currency_premium_plural')}`;
}

/**
 * A label after an icon or an amount, as the templates wrote it: one text
 * node, the space included. Split into a static space and a bound word, the
 * browser placed the word a sub-pixel apart (the screenshot diff saw it).
 */
function label(key: string, after = '') {
  return ` ${i18next.t(key)}${after}`;
}

/** the value a Handlebars `{{x}}` wrote: nothing for null and undefined */
function text(value: unknown) {
  return value == null ? '' : String(value);
}

export class Shop extends LitElement {
  static properties = {
    category: { attribute: false },
    hasSpecials: { type: Boolean },
    hasSales: { type: Boolean },
    wallet: { attribute: false },
    orbs: { attribute: false },
    cosmetics: { attribute: false },
    products: { attribute: false },
    subCategories: { attribute: false },
    specials: { attribute: false },
    productSets: { attribute: false },
    orbTab: { attribute: false },
    starterBundleHidden: { type: Boolean },
    linkOutLabel: { attribute: false },
    createZodiac: { attribute: false },
  };

  /** the selected sidebar category */
  declare category: string;
  /** the specials and sales entries show only when there are any */
  declare hasSpecials: boolean;
  declare hasSales: boolean;
  /** the wallet model: `gold_amount`, `spirit_amount`, `premium_amount` */
  declare wallet: any;
  /** the unopened booster packs; the (hidden) orb count shows their number */
  declare orbs: any;
  /** the player's cosmetics collection, read by `cosmetic_id` */
  declare cosmetics: any;
  /** the grid's products, sorted; null when the category is not a grid */
  declare products: ShopProduct[] | null;
  /** the grid's tabs, `all` first; empty when there would be only `all` */
  declare subCategories: ShopSubCategory[];
  /** the earned specials collection, for the specials category */
  declare specials: any;
  /** the spirit orbs category, passed to <duelyst-spirit-orbs> */
  declare productSets: OrbProductSet[];
  declare orbTab: string | null;
  declare starterBundleHidden: boolean;
  declare linkOutLabel: (name: string) => string | null;
  declare createZodiac: ((canvas: HTMLCanvasElement) => Zodiac) | null;

  #subCategory: string | null = ALL;
  #search: string | null = null;
  #searchTimer: ReturnType<typeof setTimeout> | null = null;
  #productsShown: ShopProduct[] | null = null;

  constructor() {
    super();
    this.category = 'spirit-orbs';
    this.hasSpecials = false;
    this.hasSales = false;
    this.wallet = null;
    this.orbs = null;
    this.cosmetics = null;
    this.products = null;
    this.subCategories = [];
    this.specials = null;
    this.productSets = [];
    this.orbTab = null;
    this.starterBundleHidden = false;
    this.linkOutLabel = () => null;
    this.createZodiac = null;
    new BackboneController(this, () => this.wallet, 'change');
    new BackboneController(this, () => this.orbs, 'add remove');
    new BackboneController(this, () => this.cosmetics, 'add');
    new BackboneController(this, () => this.specials, 'add remove');
  }

  // light DOM (§3.1): shop.scss and scroll.scss keep applying
  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#clearSearchTimer();
  }

  /** the grid's selected tab and search text, for the shell and the tests */
  get subCategory() {
    return this.#subCategory;
  }

  get search() {
    return this.#search;
  }

  protected willUpdate() {
    // a new product list is a new grid: back to `all`, no search, as a new
    // collection view started
    if (this.products !== this.#productsShown) {
      this.#productsShown = this.products;
      this.#subCategory = ALL;
      this.#search = null;
      this.#clearSearchTimer();
    }
  }

  protected updated() {
    // <duelyst-spirit-orbs> renders after this element: measure once it has
    const orbs = this.querySelector('duelyst-spirit-orbs') as LitElement | null;
    Promise.resolve(orbs ? orbs.updateComplete : null).then(() => {
      if (this.isConnected) this.#emit('shop-region-change', {});
    });
  }

  #emit(name: string, detail: Record<string, unknown>) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }

  #clearSearchTimer() {
    if (this.#searchTimer != null) clearTimeout(this.#searchTimer);
    this.#searchTimer = null;
  }

  /* region GRID */

  /** owned: bought before the grid opened, since arrived, or every cosmetic of its bundle */
  isOwned(product: ShopProduct) {
    const source = product.source;
    if (source.is_purchased) return true;
    const has = (id: unknown) =>
      this.cosmetics != null &&
      this.cosmetics.find((c: any) => c.get('cosmetic_id') === id) != null;
    if (has(source.id)) return true;
    if (source.type === 'cosmetics_bundle') {
      return (source.bundle_cosmetic_ids || []).every((id: unknown) => has(id));
    }
    return false;
  }

  /** the old collection filter: the search over four fields, then the tab */
  #matches(product: ShopProduct) {
    const source = product.source;
    let matches = true;
    const search = this.#search;
    if (search) {
      const needle = search.toLowerCase();
      const found =
        (source.sub_category_name || '').toLowerCase().indexOf(needle) >= 0 ||
        (source.name || '').toLowerCase().indexOf(needle) >= 0 ||
        (product.rarityName || '').toLowerCase().indexOf(needle) >= 0 ||
        (source.description || '').toLowerCase().indexOf(needle) >= 0;
      matches = matches && found;
    }
    const sub = this.#subCategory;
    if (sub && sub !== ALL) {
      matches =
        matches &&
        !!source.sub_category_name &&
        source.sub_category_name.toLowerCase().indexOf(sub.toLowerCase()) >= 0;
    }
    return matches;
  }

  #onSubCategory(name: string) {
    this.#emit('shop-subcategory-select', { name });
    if (name !== this.#subCategory) {
      this.#subCategory = name;
      this.requestUpdate();
    }
  }

  #onSearchKey(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    this.#clearSearchTimer();
    this.#searchTimer = setTimeout(() => {
      this.#searchTimer = null;
      if (this.#search !== input.value) {
        this.#search = input.value;
        this.requestUpdate();
      }
    }, SEARCH_DELAY);
  }

  #onSearchClear() {
    if (this.#search) {
      this.#search = null;
      this.requestUpdate();
    }
  }

  #onProduct(product: ShopProduct) {
    if (this.isOwned(product)) return;
    this.#emit('shop-product-select', {
      product: product.source,
      saleId: text(product.view.sale_id),
      salePrice: text(product.view.sale_price),
    });
  }

  #renderProduct(product: ShopProduct) {
    const v = product.view;
    // the old item view showed the <li> and the icon and hid the animation
    // with jQuery while still detached: jQuery wrote the tag's default display
    return html`<li
      class="shop-product-item${this.isOwned(product) ? ' purchased' : ''}"
      style="display: list-item;"
    >
      <div
        class="product-item-container ${text(v.category_id)}"
        data-sale-id=${text(v.sale_id)}
        data-sale-price=${text(v.sale_price)}
        @click=${() => this.#onProduct(product)}
      >
        <div class="product-shadow"></div>
        <img src=${product.iconUrl} class="product-icon" style="display: inline;" />
        <div class="product-animation" style="display: none;">
          <div class="sprite"></div>
        </div>
        ${
          v.sale_id
            ? html`<div class="sale-badge">
                <span class="sale-discount-label"
                  >${` ${text(v.sale_discount_percent)}% Off!`}</span
                >
              </div>`
            : nothing
        }
        <div class="product-info">
          ${
            v.rarity_id
              ? html`<h4
                  class="rarity"
                  style="color:${text(product.viewRarityHex)}; text-shadow:0 0 5px ${text(
                    product.viewRarityHex,
                  )};"
                >
                  ${text(product.viewRarityName)}
                </h4>`
              : nothing
          }
          <div class="price">
            ${
              v.spirit_cost
                ? html`<span class="soft-currency"
                      ><strong>${v.spirit_cost}</strong>${label('common.currency_spirit')}</span
                    >
                    <span class="or">/</span>`
                : nothing
            }
            <span class="hard-currency">${premiumPrice(v.price)}</span>
          </div>
        </div>
        <div class="you-own-this"><i class="fa fa-check"></i></div>
      </div>
    </li>`;
  }

  #renderGrid(products: ShopProduct[]) {
    return html`<div class="product-collection">
      <div class="filters">
        <ul class="sub-category-menu nav nav-tabs">
          ${(this.subCategories || []).map(
            (sub) =>
              html`<li
                role="select"
                data-value=${text(sub.title)}
                class=${text(sub.title) === this.#subCategory ? 'active' : ''}
                @click=${() => this.#onSubCategory(text(sub.title))}
              >
                <a>${text(sub.localized_title)}</a>
              </li>`,
          )}
        </ul>
        <div class="input-group search">
          <input
            type="search"
            class="form-control search-input-field"
            placeholder=${i18next.t('common.search_input_label')}
            @keyup=${(e: Event) => this.#onSearchKey(e)}
          />
          <span class="input-group-addon search-submit active"
            ><span class="fa fa-search"></span
          ></span>
          <span class="input-group-addon search-clear" @click=${() => this.#onSearchClear()}
            ><span class="fa fa-times"></span
          ></span>
        </div>
      </div>
      <ul class="product-list">
        ${products.filter((p) => this.#matches(p)).map((p) => this.#renderProduct(p))}
      </ul>
    </div>`;
  }

  /* endregion GRID */

  #renderSpecials() {
    const specials = this.specials ? this.specials.toJSON() : [];
    return html`<div class="shop-specials-container">
      <ul class="sub-category-menu nav nav-tabs hide">
        <li role="select" data-value="specials" class="specials"><a>all</a></li>
      </ul>
      <div class="tab-body">
        <div class="shop-specials">
          <ul class="shop-specials-list">
            ${specials.map(
              (special: any) =>
                html`<li class="sku ${text(special.sku)}">
                  <h2>${i18next.t('shop.' + special.description)}</h2>
                  <button
                    data-product-sku=${text(special.sku)}
                    data-price=${text(special.price)}
                    type="button"
                    class="btn btn-clean btn-clean-secondary btn-buy"
                    @click=${() => this.#emit('shop-special-select', { sku: special.sku })}
                  >
                    ${premiumPrice(special.price)}
                  </button>
                </li>`,
            )}
          </ul>
          <h1>${i18next.t('shop.specials_category_instructions')}</h1>
        </div>
      </div>
    </div>`;
  }

  #renderOrbs() {
    return html`<div class="shop-spirit-orbs-container">
      <duelyst-spirit-orbs
        .productSets=${this.productSets}
        .selected=${this.orbTab}
        .wallet=${this.wallet}
        .starterBundleHidden=${this.starterBundleHidden}
        .linkOutLabel=${this.linkOutLabel}
        .createZodiac=${this.createZodiac}
      ></duelyst-spirit-orbs>
    </div>`;
  }

  #renderRegionContent() {
    if (this.category === 'specials') return this.#renderSpecials();
    if (this.products != null) return this.#renderGrid(this.products);
    return this.#renderOrbs();
  }

  #renderCategory([value, art, key]: [string, string, string]) {
    const hidden =
      (value === 'specials' && !this.hasSpecials) || (value === 'sales' && !this.hasSales);
    const badged = value === 'specials' || value === 'sales';
    return html`<li class="shop-category">
      <button
        class="${value}${this.category === value ? ' active' : ''}${hidden ? ' hide' : ''}"
        data-value=${value}
        @click=${() => this.#emit('shop-category-select', { category: value })}
      >
        <img src=${scaled(art)} />${label(key, badged ? ' ' : '')}${
          badged ? html`<span class="badge">!</span>` : nothing
        }
      </button>
    </li>`;
  }

  render() {
    const wallet = this.wallet;
    const gold = (wallet && wallet.get('gold_amount')) || 0;
    const spirit = (wallet && wallet.get('spirit_amount')) || 0;
    const premium = (wallet && wallet.get('premium_amount')) ?? 0;
    const orbCount = this.orbs ? this.orbs.length : 0;
    // The template wrote `<i class="fa …" />`; jQuery 2's .html() expanded
    // that to an empty `<i></i>`, so the amounts and labels sit beside the icon.
    return html`<button
        type="button"
        class="btn btn-clean btn-user-cancel btn-cancel-primary btn-nav-back"
      ></button>
      <div class="shop-sidebar">
        <div>
          <ul class="shop-menu">
            ${CATEGORIES.map((c) => this.#renderCategory(c))}
          </ul>
          <ul class="inventory-list">
            <li><span class="icon-gold"></span> <span class="gold-amount">${gold}</span></li>
            <li class="uppercase">
              <i class="fa fa-circle icon-spirit"></i>
              <span class="spirit-amount">${spirit}</span>${label('common.currency_spirit')}
            </li>
            <li class="hide">
              <i class="fa fa-dot-circle-o"></i>
              <span class="spirit-orb-count">${orbCount}</span>${label('common.spirit_orb_plural')}
            </li>
          </ul>
          <ul class="inventory-list">
            <li class="premium-currency-amount">
              <i class="fa icon-premium"></i>
              <span class="premium-amount">${premium}</span
              >${label('common.currency_premium_emphasized_plural')}
            </li>
          </ul>
          <button class="btn-redeem-gift-code" @click=${() => this.#emit('redeem-gift-code', {})}>
            <i class="fa fa-gift"></i>${label('shop.gift_code_button_label')}
          </button>
          <button class="btn-get-help hide">
            <i class="fa fa-question"></i>${label('shop.help_button_label')}
          </button>
        </div>
      </div>
      ${keyed(
        this.category,
        html`<div class="shop-product-collection-region scrollable">
          <div class="scrollable-inner">${this.#renderRegionContent()}</div>
          <div class="scrollable-bar-horizontal">
            <div class="scrollable-bar-horizontal-inner"></div>
          </div>
          <div class="scrollable-bar-vertical">
            <div class="scrollable-bar-vertical-inner"></div>
          </div>
        </div>`,
      )}`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, Shop);
