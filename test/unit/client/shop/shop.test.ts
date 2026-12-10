import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';
import type {
  Shop,
  ShopProduct,
  ShopSubCategory,
} from '../../../../apps/client/ui/components/shop/shop';
import type { SpiritOrbs } from '../../../../apps/client/ui/components/shop/spirit-orbs';
import * as OLD from '../../fixtures/shop-old-templates';

const require = createRequire(import.meta.url);
const Backbone = require('backbone');
const LOCALES = '../../../../apps/client/localization/locales/en';

let TAG: string;
let SEARCH_DELAY: number;
let scaled: (path: string) => string;

/**
 * An element tree as data: tag, attributes, collapsed text. Lit's comments
 * drop out, and so does an empty style attribute. The Lit elements are
 * `display: contents`, so they stand for their children here.
 */
function shape(node: Node): any {
  if (node.nodeType === 3) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    return text || null;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  if (el.tagName.toLowerCase().startsWith('duelyst-')) return shapeOf(el);
  const attrs = Object.fromEntries(
    [...el.attributes]
      .filter((a) => !(a.name === 'style' && a.value.trim() === ''))
      .map((a) => [
        a.name,
        a.name === 'class'
          ? a.value.split(/\s+/).filter(Boolean).sort().join(' ')
          : a.name === 'style'
            ? a.value.replace(/\s+/g, '').replace(/;$/, '')
            : a.value,
      ]),
  );
  return {
    tag: el.tagName.toLowerCase(),
    attrs,
    children: [...el.childNodes].flatMap((c) => {
      const s = shape(c);
      return s == null ? [] : Array.isArray(s) ? s : [s];
    }),
  };
}

function shapeOf(root: Element): any[] {
  return [...root.childNodes].flatMap((c) => {
    const s = shape(c);
    return s == null ? [] : Array.isArray(s) ? s : [s];
  });
}

/**
 * What Marionette's render put in the DOM: the template through jQuery 2's
 * .html(), whose htmlPrefilter expands `<i … />` into `<i …></i>`.
 */
const JQUERY_XHTML_TAG = /<(?!area|br|col|embed|hr|img|input|link|meta|param)(([\w:]+)[^>]*)\/>/gi;
const jqueryHtml = (markup: string) => markup.replace(JQUERY_XHTML_TAG, '<$1></$2>');

const RARITIES: Record<number, { name: string; hex: string }> = {
  1: { name: 'Common', hex: '#ffffff' },
  2: { name: 'Rare', hex: '#2196f3' },
};

function product(source: Record<string, any>, view: Record<string, any> = {}): ShopProduct {
  const v: Record<string, any> = { spirit_cost: 0, ...source, ...view };
  return {
    source,
    view: v,
    iconUrl: `resources/shop/${source.sku}.png`,
    rarityName: RARITIES[source.rarity_id]?.name ?? '',
    viewRarityName: RARITIES[v.rarity_id]?.name ?? '',
    viewRarityHex: RARITIES[v.rarity_id]?.hex ?? '',
  };
}

const PRODUCTS: ShopProduct[] = [
  product(
    {
      id: 11,
      sku: 'EMOTE_A',
      name: 'Happy Argeon',
      description: 'smiles',
      sub_category_name: 'Lyonar',
      category_id: 'emote',
      rarity_id: 1,
      price: 100,
    },
    { spirit_cost: 40 },
  ),
  product({
    id: 12,
    sku: 'EMOTE_B',
    name: 'Sad Reva',
    sub_category_name: 'Songhai',
    category_id: 'emote',
    rarity_id: 2,
    price: 200,
    is_purchased: true,
  }),
  product(
    {
      id: 13,
      sku: 'EMOTE_C',
      name: 'Angry Ziran',
      sub_category_name: 'Lyonar',
      category_id: 'emote',
      rarity_id: 2,
      price: 300,
    },
    { sale_id: '-Ksale', sale_price: 150, sale_discount_percent: 50, price: 150 },
  ),
  product({
    sku: 'Bundle_Lyonar',
    name: 'emote_bundle_argeon_name',
    sub_category_name: 'Lyonar',
    category_id: 'bundles',
    type: 'cosmetics_bundle',
    bundle_cosmetic_ids: [21, 22],
    gold: 300,
  }),
];

const SUBS: ShopSubCategory[] = [
  { title: 'all', localized_title: 'All' },
  { title: 'Lyonar', localized_title: 'Lyonar' },
  { title: 'Songhai', localized_title: 'Songhai' },
];

/* region THE OLD VIEWS, REBUILT */

/** the old ShopProductItemView after render + show (animation-delay aside, see below) */
function oldProduct(p: ShopProduct, owned: boolean) {
  const li = document.createElement('li');
  li.className = 'shop-product-item';
  li.innerHTML = jqueryHtml(Handlebars.compile(OLD.PRODUCT)(p.view));
  const container = li.querySelector('.product-item-container')!;
  container.classList.add(p.view.category_id);
  (li.querySelector('.product-animation') as HTMLElement).style.display = 'none';
  const icon = li.querySelector('.product-icon') as HTMLImageElement;
  icon.style.display = 'inline';
  icon.setAttribute('src', p.iconUrl);
  li.style.display = 'list-item';
  if (owned) li.classList.add('purchased');
  return li;
}

/** the old collection view after onRender, onShow and setSubCategory(sub) */
function oldGrid(
  products: ShopProduct[],
  subs: ShopSubCategory[],
  sub: string,
  visible: ShopProduct[],
  owned: (p: ShopProduct) => boolean,
) {
  const root = document.createElement('div');
  root.className = 'product-collection';
  const categories = subs.map((s, i) => ({ ...s, is_active: i == 0 }));
  root.innerHTML = jqueryHtml(Handlebars.compile(OLD.COLLECTION)({ categories }));
  root.querySelectorAll('.sub-category-menu li').forEach((li) => li.classList.remove('active'));
  root.querySelector('.search-submit')!.classList.add('active');
  root.querySelector('.search-clear')!.classList.remove('active');
  root.querySelector(`.sub-category-menu [data-value='${sub}']`)?.classList.add('active');
  const list = root.querySelector('.product-list')!;
  list.innerHTML = '';
  for (const p of visible) list.append(oldProduct(p, owned(p)));
  return root;
}

function oldSpecials(specials: any[]) {
  const root = document.createElement('div');
  root.className = 'shop-specials-container';
  root.innerHTML = jqueryHtml(Handlebars.compile(OLD.SPECIALS)({ specials }));
  return root;
}

/**
 * The old layout after render + show with `content` shown in its region, as
 * UtilsUI.overlayScrollbars wrapped it.
 */
function oldShop(
  content: Element,
  opts: {
    category?: string;
    gold?: number;
    spirit?: number;
    premium?: number;
    orbs?: number;
    specials?: boolean;
    sales?: boolean;
  } = {},
) {
  const root = document.createElement('div');
  root.className = 'shop-layout';
  root.innerHTML = jqueryHtml(Handlebars.compile(OLD.LAYOUT)({}));
  root.querySelector('.gold-amount')!.textContent = String(opts.gold || 0);
  root.querySelector('.spirit-amount')!.textContent = String(opts.spirit || 0);
  root.querySelector('.spirit-orb-count')!.textContent = String(opts.orbs ?? 0);
  root.querySelector('.premium-amount')!.textContent = String(opts.premium ?? 0);
  if (opts.specials) root.querySelector('.shop-menu .specials')!.classList.remove('hide');
  if (opts.sales) root.querySelector('.shop-menu .sales')!.classList.remove('hide');
  if (opts.category && opts.category !== 'spirit-orbs') {
    root.querySelectorAll('.shop-menu button').forEach((b) => b.classList.remove('active'));
    root.querySelector(`.shop-menu [data-value='${opts.category}']`)!.classList.add('active');
  }
  const region = root.querySelector('.shop-product-collection-region')!;
  region.innerHTML = '';
  const inner = document.createElement('div');
  inner.className = 'scrollable-inner';
  inner.append(content);
  region.append(inner);
  region.insertAdjacentHTML(
    'beforeend',
    "<div class='scrollable-bar-horizontal'><div class='scrollable-bar-horizontal-inner'></div></div>" +
      "<div class='scrollable-bar-vertical'><div class='scrollable-bar-vertical-inner'></div></div>",
  );
  region.classList.add('scrollable');
  return root;
}

/* endregion THE OLD VIEWS, REBUILT */

async function mount(props: Partial<Shop> = {}) {
  const host = document.createElement('div');
  host.className = 'shop-layout';
  const el = document.createElement(TAG) as Shop;
  Object.assign(el, {
    wallet: new Backbone.Model({ gold_amount: 120, spirit_amount: 30 }),
    orbs: new Backbone.Collection([{}, {}]),
    cosmetics: new Backbone.Collection([]),
    specials: new Backbone.Collection([]),
    ...props,
  });
  host.append(el);
  document.body.appendChild(host);
  await settle(el);
  return { host, el };
}

async function settle(el: Shop) {
  await el.updateComplete;
  const orbs = el.querySelector('duelyst-spirit-orbs') as SpiritOrbs | null;
  if (orbs) await orbs.updateComplete;
}

function grid() {
  return { category: 'emotes', products: PRODUCTS, subCategories: SUBS };
}

function captured(el: Element, name: string) {
  const seen: any[] = [];
  el.addEventListener(name, (e) => seen.push((e as CustomEvent).detail));
  return seen;
}

const skus = (el: Element) =>
  [...el.querySelectorAll('.product-list .product-item-container')].map((c) => {
    const icon = c.querySelector('.product-icon')!.getAttribute('src')!;
    return icon.replace(/^.*\/|\.png$/g, '');
  });

describe('<duelyst-shop> (#107)', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'en',
      resources: {
        en: {
          translation: {
            common: require(`${LOCALES}/common.json`),
            shop: require(`${LOCALES}/shop.json`),
          },
        },
      },
    });
    ({ TAG, SEARCH_DELAY } = await import('../../../../apps/client/ui/components/shop/shop'));
    const RSX = (await import('@duelyst/data/resources')).default;
    // @ts-expect-error -- CommonJS module.exports
    const CONFIG = (await import('@duelyst/common/config')).default;
    scaled = (path) => RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS);
    // the old helpers
    Handlebars.registerHelper('localize', (key: any) => i18next.t(key));
    Handlebars.registerHelper('imageForResourceScale', (path: string) => scaled(path));
    Handlebars.registerHelper('localizedShopKey', (key: any) => i18next.t('shop.' + key));
    Handlebars.registerHelper(
      'formatPremiumCurrency',
      (value: unknown) =>
        new Handlebars.SafeString(
          '<strong>' + value + '</strong> ' + i18next.t('common.currency_premium_plural'),
        ),
    );
    Handlebars.registerHelper('rarityNameForId', (id: number) => RARITIES[id].name);
    Handlebars.registerHelper('rarityHexColorForId', (id: number) => RARITIES[id].hex);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('renders the old layout on the spirit orbs, the wallet filled in', async () => {
    const { host, el } = await mount();
    const orbs = el.querySelector('duelyst-spirit-orbs')!;
    // <duelyst-spirit-orbs> is #105's, tested there: here, where it sits
    const container = document.createElement('div');
    container.className = 'shop-spirit-orbs-container';
    container.append(...[...orbs.childNodes].map((n) => n.cloneNode(true)));
    expect(shapeOf(host)).toEqual(shapeOf(oldShop(container, { gold: 120, spirit: 30, orbs: 2 })));
  });

  it('shows the specials and sales entries only when there are any', async () => {
    const { host, el } = await mount({ hasSpecials: true, hasSales: true });
    const container = document.createElement('div');
    container.className = 'shop-spirit-orbs-container';
    container.append(
      ...[...el.querySelector('duelyst-spirit-orbs')!.childNodes].map((n) => n.cloneNode(true)),
    );
    expect(shapeOf(host)).toEqual(
      shapeOf(oldShop(container, { gold: 120, spirit: 30, orbs: 2, specials: true, sales: true })),
    );
  });

  it('renders the old product grid, owned products marked', async () => {
    const cosmetics = new Backbone.Collection([{ cosmetic_id: 21 }, { cosmetic_id: 22 }]);
    const { host, el } = await mount({ ...grid(), cosmetics });
    const owned = (p: ShopProduct) => p.source.is_purchased || p.source.sku === 'Bundle_Lyonar';
    const old = oldShop(oldGrid(PRODUCTS, SUBS, 'all', PRODUCTS, owned), {
      category: 'emotes',
      gold: 120,
      spirit: 30,
      orbs: 2,
    });
    expect(shapeOf(host)).toEqual(shapeOf(old));
    expect(el.isOwned(PRODUCTS[3])).toBe(true);
  });

  it('writes each label beside its amount as one text node, the space included', async () => {
    const { el } = await mount(grid());
    // a static space and a bound word drew the word a sub-pixel apart
    const words = (parent: Element) =>
      [...parent.childNodes]
        .filter((n) => n.nodeType === 3 && n.textContent!.trim() !== '')
        .map((n) => n.textContent);
    expect(words(el.querySelector('.premium-currency-amount')!)).toEqual([' DIAMONDS']);
    expect(words(el.querySelector('.inventory-list .uppercase')!)).toEqual([' Spirit']);
    expect(words(el.querySelector('.soft-currency')!)).toEqual([' Spirit']);
    expect(words(el.querySelector('.hard-currency')!)).toEqual([' Diamonds']);
    expect(words(el.querySelector('.shop-menu .specials')!)).toEqual([' Specials ']);
  });

  it('prints a missing price as the old helper did (#109)', async () => {
    const { el } = await mount(grid());
    const bundle = el.querySelectorAll('.hard-currency strong')[3];
    expect(bundle.textContent).toBe('undefined');
  });

  it('has no tabs when every product is in one sub-category', async () => {
    const { el } = await mount({ ...grid(), subCategories: [] });
    expect(el.querySelectorAll('.sub-category-menu li')).toHaveLength(0);
    expect(el.querySelectorAll('.product-list li')).toHaveLength(4);
  });

  it('filters on a tab, reporting every click', async () => {
    const { host, el } = await mount(grid());
    const seen = captured(el, 'shop-subcategory-select');
    const tab = (v: string) =>
      el.querySelector(`.sub-category-menu li[data-value='${v}']`) as HTMLElement;
    tab('Songhai').click();
    await settle(el);
    tab('Songhai').click();
    expect(seen).toEqual([{ name: 'Songhai' }, { name: 'Songhai' }]);
    expect(skus(el)).toEqual(['EMOTE_B']);
    const owned = (p: ShopProduct) => !!p.source.is_purchased;
    const old = oldShop(oldGrid(PRODUCTS, SUBS, 'Songhai', [PRODUCTS[1]], owned), {
      category: 'emotes',
      gold: 120,
      spirit: 30,
      orbs: 2,
    });
    expect(shapeOf(host)).toEqual(shapeOf(old));
    tab('Lyonar').click();
    await settle(el);
    expect(skus(el)).toEqual(['EMOTE_A', 'EMOTE_C', 'Bundle_Lyonar']);
    expect(el.subCategory).toBe('Lyonar');
  });

  it('searches name, sub-category, rarity and description half a second after a key', async () => {
    const { el } = await mount(grid());
    vi.useFakeTimers();
    const input = el.querySelector('.search-input-field') as HTMLInputElement;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new KeyboardEvent('keyup'));
      vi.advanceTimersByTime(SEARCH_DELAY - 1);
      await settle(el);
    };
    await type('rare');
    expect(skus(el)).toHaveLength(4);
    vi.advanceTimersByTime(1);
    await settle(el);
    expect(skus(el)).toEqual(['EMOTE_B', 'EMOTE_C']);
    await type('SMILES');
    vi.advanceTimersByTime(1);
    await settle(el);
    expect(skus(el)).toEqual(['EMOTE_A']);
    await type('songhai');
    vi.advanceTimersByTime(1);
    await settle(el);
    expect(skus(el)).toEqual(['EMOTE_B']);
    // the search combines with the tab
    (el.querySelector(`.sub-category-menu li[data-value='Lyonar']`) as HTMLElement).click();
    await settle(el);
    expect(skus(el)).toEqual([]);
    // the clear button (never shown: only the first render set its state)
    (el.querySelector('.search-clear') as HTMLElement).click();
    await settle(el);
    expect(skus(el)).toEqual(['EMOTE_A', 'EMOTE_C', 'Bundle_Lyonar']);
    expect(el.search).toBe(null);
  });

  it('starts a new product list on `all`, with no search', async () => {
    const { el } = await mount(grid());
    (el.querySelector(`.sub-category-menu li[data-value='Songhai']`) as HTMLElement).click();
    await settle(el);
    el.products = PRODUCTS.slice(0, 3);
    await settle(el);
    expect(el.subCategory).toBe('all');
    expect(skus(el)).toEqual(['EMOTE_A', 'EMOTE_B', 'EMOTE_C']);
  });

  it('reports a product to buy with its sale, and ignores an owned one', async () => {
    const { el } = await mount(grid());
    const seen = captured(el, 'shop-product-select');
    const items = el.querySelectorAll<HTMLElement>('.product-item-container');
    items[0].click();
    items[1].click();
    items[2].click();
    expect(seen).toEqual([
      { product: PRODUCTS[0].source, saleId: '', salePrice: '' },
      { product: PRODUCTS[2].source, saleId: '-Ksale', salePrice: '150' },
    ]);
  });

  it('marks a product owned the moment its cosmetic arrives, and a bundle once all have', async () => {
    const cosmetics = new Backbone.Collection([]);
    const { el } = await mount({ ...grid(), cosmetics });
    const seen = captured(el, 'shop-product-select');
    const item = (i: number) => el.querySelectorAll('.shop-product-item')[i];
    expect(item(0).classList.contains('purchased')).toBe(false);
    cosmetics.add({ cosmetic_id: 11 });
    cosmetics.add({ cosmetic_id: 21 });
    await settle(el);
    expect(item(0).classList.contains('purchased')).toBe(true);
    expect(item(3).classList.contains('purchased')).toBe(false);
    cosmetics.add({ cosmetic_id: 22 });
    await settle(el);
    expect(item(3).classList.contains('purchased')).toBe(true);
    (item(0).firstElementChild as HTMLElement).click();
    (item(3).firstElementChild as HTMLElement).click();
    expect(seen).toEqual([]);
  });

  it('renders the old specials list, live, and reports a special to buy', async () => {
    const specials = new Backbone.Collection([
      { sku: 'BRONZE', description: 'BRONZE_DIVISION_STARTER_SPECIAL_description', gold: 150 },
    ]);
    const { host, el } = await mount({ category: 'specials', specials, hasSpecials: true });
    const old = () =>
      oldShop(oldSpecials(specials.toJSON()), {
        category: 'specials',
        gold: 120,
        spirit: 30,
        orbs: 2,
        specials: true,
      });
    expect(shapeOf(host)).toEqual(shapeOf(old()));
    specials.add({ sku: 'SILVER', description: 'SILVER_DIVISION_STARTER_SPECIAL_description' });
    await settle(el);
    expect(shapeOf(host)).toEqual(shapeOf(old()));
    const seen = captured(el, 'shop-special-select');
    (el.querySelector("[data-product-sku='SILVER']") as HTMLElement).click();
    expect(seen).toEqual([{ sku: 'SILVER' }]);
  });

  it('reports the menu and the gift code button, and gives each category a fresh region', async () => {
    const { el } = await mount();
    const categories = captured(el, 'shop-category-select');
    const gifts = captured(el, 'redeem-gift-code');
    (el.querySelector("button[data-value='emotes']") as HTMLElement).click();
    (el.querySelector('.btn-redeem-gift-code') as HTMLElement).click();
    expect(categories).toEqual([{ category: 'emotes' }]);
    expect(gifts).toEqual([{}]);
    // the shell answers with the category's products
    const region = el.querySelector('.shop-product-collection-region');
    Object.assign(el, grid());
    await settle(el);
    expect(el.querySelector('.shop-product-collection-region')).not.toBe(region);
    expect(el.querySelector('.shop-menu .active')!.getAttribute('data-value')).toBe('emotes');
  });

  it('asks for the scrollbars once the region is rendered, orbs included', async () => {
    const host = document.createElement('div');
    const el = document.createElement(TAG) as Shop;
    const seen: boolean[] = [];
    host.addEventListener('shop-region-change', () =>
      seen.push(el.querySelector('duelyst-spirit-orbs .tab-body') != null),
    );
    host.append(el);
    document.body.append(host);
    await settle(el);
    await new Promise((r) => setTimeout(r, 0));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
  });

  it('follows the wallet and the orbs live', async () => {
    const wallet = new Backbone.Model({ gold_amount: 10 });
    const orbs = new Backbone.Collection([]);
    const { el } = await mount({ wallet, orbs });
    const text = (s: string) => el.querySelector(s)!.textContent;
    expect([text('.gold-amount'), text('.spirit-amount'), text('.premium-amount')]).toEqual([
      '10',
      '0',
      '0',
    ]);
    wallet.set({ gold_amount: 5, spirit_amount: 7, premium_amount: 3 });
    orbs.add({});
    await settle(el);
    expect([
      text('.gold-amount'),
      text('.spirit-amount'),
      text('.premium-amount'),
      text('.spirit-orb-count'),
    ]).toEqual(['5', '7', '3', '1']);
  });

  it('leaves no listener and no timer behind', async () => {
    const wallet = new Backbone.Model({});
    const orbs = new Backbone.Collection([]);
    const cosmetics = new Backbone.Collection([]);
    const specials = new Backbone.Collection([]);
    const { host, el } = await mount({ wallet, orbs, cosmetics, specials, ...grid() });
    vi.useFakeTimers();
    const input = el.querySelector('.search-input-field') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keyup'));
    expect(vi.getTimerCount()).toBe(1);
    expect(cosmetics._events?.add?.length).toBe(1);
    host.remove();
    expect(vi.getTimerCount()).toBe(0);
    for (const [target, event] of [
      [wallet, 'change'],
      [orbs, 'add'],
      [orbs, 'remove'],
      [cosmetics, 'add'],
      [specials, 'add'],
      [specials, 'remove'],
    ] as const) {
      expect((target as any)._events?.[event] ?? [], event).toHaveLength(0);
    }
  });
});
