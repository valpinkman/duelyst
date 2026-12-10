import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';
import type {
  OrbProductSet,
  SpiritOrbs,
  Zodiac,
} from '../../../../apps/client/ui/components/shop/spirit-orbs';
import type { SpiritOrbsModal } from '../../../../apps/client/ui/components/shop/spirit-orbs-modal';
import * as OLD from '../../fixtures/spirit-orbs-old-templates';

const require = createRequire(import.meta.url);
const Backbone = require('backbone');
const LOCALES = '../../../../apps/client/localization/locales/en';

let TAG: string;
let MODAL_TAG: string;
let productIcon: (name: unknown) => string;

/**
 * An element tree as data: tag, attributes, collapsed text. Lit's comments
 * drop out, and so does an empty style attribute. The two Lit elements are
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

const SETS: OrbProductSet[] = [
  {
    name: 'core',
    title: 'Core',
    cardSetId: 1,
    packProducts: [
      {
        sku: 'BOOSTER1_GOLD',
        localized_name: '1 Spirit Orb',
        icon_image_resource_name: 'shop_1_orb',
        qty: 1,
        card_set: 1,
        gold: 50,
      },
      {
        sku: 'STARTERBUNDLE_201604',
        localized_name: 'Starter Bundle',
        icon_image_resource_name: 'shop_10_orbs',
        qty: 10,
        card_set: 1,
        gold: 300,
      },
      {
        sku: 'BOOSTER50',
        localized_name: '50 Spirit Orbs',
        icon_image_resource_name: 'shop_40_orbs',
        qty: 50,
        card_set: 1,
        gold: 2000,
      },
    ],
  },
  {
    name: 'shimzar',
    title: 'Shimzar',
    cardSetId: 2,
    packProducts: [
      {
        sku: 'SHIMZAR_BOOSTER1_GOLD',
        localized_name: '1 Shimzar Orb',
        icon_image_resource_name: 'shop_1_shimzar_orb',
        qty: 1,
        card_set: 2,
        gold: 50,
        set_is_complete: true,
      },
      {
        sku: 'SHIMZAR_PREMIUM',
        localized_name: 'Premium Orbs',
        icon_image_resource_name: 'shop_2_shimzar_orbs',
        qty: 3,
        card_set: 2,
        price: 300,
      },
    ],
  },
];

const LABELS: Record<string, string | null> = {
  core: 'View all cards in Core Set',
  shimzar: null,
};

function fakeZodiac(): Zodiac & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    draw: () => calls.push('draw'),
    startDrawing: () => calls.push('start'),
    stopDrawing: () => calls.push('stop'),
    generateStartPoints: () => calls.push('start-points'),
    generateDestinationPoints: () => calls.push('destination-points'),
  };
}

/**
 * The collection view as it stood after onRender + onShow: its template, the
 * wallet's unaffordable products greyed out, then setSubCategory(selected)
 * and its deferred link-out reveal.
 */
function oldCollection(selected: string, gold: number, linkOut = true) {
  const root = document.createElement('div');
  root.className = 'shop-spirit-orbs-container';
  root.innerHTML = jqueryHtml(Handlebars.compile(OLD.COLLECTION)({ packProductSets: SETS }));
  for (const btn of root.querySelectorAll<HTMLElement>('.product-for-gold .btn-buy')) {
    if (gold < parseInt(btn.dataset.gold!, 10)) btn.classList.add('disabled');
  }
  root.querySelectorAll('.nav-tabs li').forEach((li) => li.classList.remove('active'));
  root.querySelector(`.nav-tabs [data-value='${selected}']`)!.classList.add('active');
  root.querySelectorAll('div.shop-spirit-orbs').forEach((d) => d.classList.add('hide'));
  root.querySelector(`.tab-body div.${selected}`)!.classList.remove('hide');
  const btn = root.querySelector('.card-set-link-out-btn')!;
  btn.classList.add('hide');
  if (LABELS[selected] != null) {
    root.querySelector('.card-set-link-out-label')!.textContent = LABELS[selected];
    if (linkOut) btn.classList.remove('hide');
  }
  return root;
}

function oldModal(selected: string, wallet: { gold: number; premium?: number }, orbs: number) {
  const root = document.createElement('div');
  root.className = 'shop-spirit-orbs-modal';
  root.innerHTML = jqueryHtml(Handlebars.compile(OLD.MODAL)({}));
  root.querySelector('.gold-amount')!.textContent = String(wallet.gold);
  root.querySelector('.spirit-orb-count')!.textContent = String(orbs);
  root.querySelector('.premium-amount')!.textContent = String(wallet.premium ?? 0);
  const region = root.querySelector('.shop-product-collection-region')!;
  region.innerHTML = '';
  region.append(oldCollection(selected, wallet.gold));
  return root;
}

/**
 * What Marionette's render put in the DOM: the template through jQuery 2's
 * .html(), whose htmlPrefilter expands `<i … />` into `<i …></i>` (the old
 * footer relied on it). A bare innerHTML would leave the <i> open instead.
 */
const JQUERY_XHTML_TAG = /<(?!area|br|col|embed|hr|img|input|link|meta|param)(([\w:]+)[^>]*)\/>/gi;
const jqueryHtml = (markup: string) => markup.replace(JQUERY_XHTML_TAG, '<$1></$2>');

const tick = () => new Promise((r) => setTimeout(r, 0));

async function mountOrbs(props: Partial<SpiritOrbs> = {}) {
  const host = document.createElement('div');
  host.className = 'shop-spirit-orbs-container';
  const el = document.createElement(TAG) as SpiritOrbs;
  Object.assign(el, {
    productSets: SETS,
    selected: 'core',
    wallet: new Backbone.Model({ gold_amount: 100 }),
    linkOutLabel: (name: string) => LABELS[name] ?? null,
    ...props,
  });
  host.append(el);
  document.body.appendChild(host);
  await el.updateComplete;
  return { host, el };
}

async function mountModal(props: Partial<SpiritOrbsModal> = {}) {
  const host = document.createElement('div');
  host.className = 'shop-spirit-orbs-modal';
  const el = document.createElement(MODAL_TAG) as SpiritOrbsModal;
  Object.assign(el, {
    productSets: SETS,
    selected: 'core',
    wallet: new Backbone.Model({ gold_amount: 100, premium_amount: 7 }),
    orbs: new Backbone.Collection([{}, {}]),
    linkOutLabel: (name: string) => LABELS[name] ?? null,
    ...props,
  });
  host.append(el);
  document.body.appendChild(host);
  await el.updateComplete;
  const orbs = el.querySelector(TAG) as SpiritOrbs;
  await orbs.updateComplete;
  return { host, el, orbs };
}

function captured(el: Element, name: string) {
  const seen: any[] = [];
  el.addEventListener(name, (e) => seen.push((e as CustomEvent).detail));
  return seen;
}

describe('<duelyst-spirit-orbs> and <duelyst-spirit-orbs-modal> (#105)', () => {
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
    ({ TAG, productIcon } = await import('../../../../apps/client/ui/components/shop/spirit-orbs'));
    ({ TAG: MODAL_TAG } =
      await import('../../../../apps/client/ui/components/shop/spirit-orbs-modal'));
    // the old helpers, resolving through the same RSX lookup the element uses
    Handlebars.registerHelper('localize', (key: any) => i18next.t(key));
    Handlebars.registerHelper('imageForResourceName', (name: unknown) => name);
    Handlebars.registerHelper('imageForResourceScale', (name: unknown) => productIcon(name));
    // only inside an HTML comment of the old template
    Handlebars.registerHelper('formatCurrency', (n: unknown) => String(n));
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('resolves product art through RSX', () => {
    expect(productIcon('shop_1_orb')).toMatch(/shop/);
    expect(productIcon(undefined)).toBe('');
  });

  it('renders the old collection markup once the link-out has revealed', async () => {
    const { host, el } = await mountOrbs();
    // the reveal waits a tick, as the old _.defer did
    expect(el.querySelector('.card-set-link-out-btn')!.classList.contains('hide')).toBe(true);
    expect(shapeOf(host)).toEqual(shapeOf(oldCollection('core', 100, false)));
    await tick();
    await el.updateComplete;
    expect(shapeOf(host)).toEqual(shapeOf(oldCollection('core', 100)));
  });

  it('renders the old modal markup, footer included', async () => {
    const { host, orbs } = await mountModal();
    await tick();
    await orbs.updateComplete;
    expect(shapeOf(host)).toEqual(shapeOf(oldModal('core', { gold: 100, premium: 7 }, 2)));
  });

  it('renders the footer icons as empty <i>, the count and label beside them (as jQuery did)', async () => {
    const { el } = await mountModal();
    for (const icon of el.querySelectorAll('.inventory-list i.fa')) {
      expect(icon.childNodes).toHaveLength(0);
    }
    expect(el.querySelector('i.fa-dot-circle-o + .spirit-orb-count')).not.toBeNull();
    expect(el.querySelector('i.icon-premium + .premium-amount')).not.toBeNull();
  });

  it('follows the wallet and the orb collection live', async () => {
    const wallet = new Backbone.Model({ gold_amount: 100 });
    const orbsCollection = new Backbone.Collection([{}]);
    const { el } = await mountModal({ wallet, orbs: orbsCollection });
    expect(el.querySelector('.gold-amount')!.textContent).toBe('100');
    expect(el.querySelector('.premium-amount')!.textContent).toBe('0');
    expect(el.querySelector('.spirit-orb-count')!.textContent).toBe('1');
    wallet.set({ gold_amount: 40, premium_amount: 5 });
    orbsCollection.add({});
    await el.updateComplete;
    expect(el.querySelector('.gold-amount')!.textContent).toBe('40');
    expect(el.querySelector('.premium-amount')!.textContent).toBe('5');
    expect(el.querySelector('.spirit-orb-count')!.textContent).toBe('2');
  });

  it('greys out what the wallet cannot afford, and never undoes it', async () => {
    const wallet = new Backbone.Model({ gold_amount: 400 });
    const { el } = await mountOrbs({ wallet });
    const btn = (sku: string) => el.querySelector(`[data-product-sku='${sku}']`)!;
    expect(btn('BOOSTER1_GOLD').classList.contains('disabled')).toBe(false);
    expect(btn('STARTERBUNDLE_201604').classList.contains('disabled')).toBe(false);
    expect(btn('BOOSTER50').classList.contains('disabled')).toBe(true);
    expect(btn('SHIMZAR_BOOSTER1_GOLD').classList.contains('disabled')).toBe(true);
    expect(btn('SHIMZAR_PREMIUM').classList.contains('disabled')).toBe(false);
    wallet.set('gold_amount', 100);
    await el.updateComplete;
    expect(btn('STARTERBUNDLE_201604').classList.contains('disabled')).toBe(true);
    wallet.set('gold_amount', 5000);
    await el.updateComplete;
    expect(btn('STARTERBUNDLE_201604').classList.contains('disabled')).toBe(true);
  });

  it('switches tabs on click and reports every click', async () => {
    const { el } = await mountOrbs();
    const seen = captured(el, 'orbs-tab-select');
    (el.querySelector("li[data-value='shimzar']") as HTMLElement).click();
    await el.updateComplete;
    (el.querySelector("li[data-value='shimzar']") as HTMLElement).click();
    expect(seen).toEqual([
      { name: 'shimzar', changed: true },
      { name: 'shimzar', changed: false },
    ]);
    await tick();
    await el.updateComplete;
    const host = el.parentElement!;
    // shimzar has no link-out: the button stays hidden, its label the last one
    const old = oldCollection('shimzar', 100);
    old.querySelector('.card-set-link-out-label')!.textContent = 'View all cards in Core Set';
    expect(shapeOf(host)).toEqual(shapeOf(old));
  });

  it('reports a product to buy and the link-out', async () => {
    const { el } = await mountOrbs();
    const buys = captured(el, 'product-select');
    const links = captured(el, 'card-set-link-out');
    (el.querySelector("[data-product-sku='BOOSTER1_GOLD']") as HTMLElement).click();
    (el.querySelector('.card-set-link-out-btn') as HTMLElement).click();
    expect(buys).toEqual([{ sku: 'BOOSTER1_GOLD' }]);
    expect(links).toEqual([{ name: 'core' }]);
  });

  it('hides the starter bundle once bought', async () => {
    const { el } = await mountOrbs();
    const li = () => el.querySelector<HTMLElement>('li.STARTERBUNDLE_201604')!;
    expect(li().style.display).toBe('');
    el.starterBundleHidden = true;
    await el.updateComplete;
    expect(li().style.display).toBe('none');
  });

  it('drives the zodiac: drawn once, animated on hover, reshuffled per tab, stopped on removal', async () => {
    const zodiac = fakeZodiac();
    const { el } = await mountOrbs({ createZodiac: () => zodiac });
    expect(zodiac.calls).toEqual(['draw']);
    await tick();
    expect(zodiac.calls).toEqual(['draw', 'start-points', 'destination-points', 'draw']);
    const btn = el.querySelector('.card-set-link-out-btn')!;
    btn.dispatchEvent(new MouseEvent('mouseover'));
    btn.dispatchEvent(new MouseEvent('mouseout'));
    expect(zodiac.calls.slice(-2)).toEqual(['start', 'stop']);
    el.remove();
    expect(zodiac.calls[zodiac.calls.length - 1]).toBe('stop');
  });

  it('leaves no wallet listener and no timer behind', async () => {
    vi.useFakeTimers();
    const wallet = new Backbone.Model({ gold_amount: 100 });
    const orbsCollection = new Backbone.Collection([]);
    const host = document.createElement('div');
    const el = document.createElement(MODAL_TAG) as SpiritOrbsModal;
    Object.assign(el, {
      productSets: SETS,
      selected: 'core',
      wallet,
      orbs: orbsCollection,
      linkOutLabel: (name: string) => LABELS[name] ?? null,
    });
    host.append(el);
    document.body.append(host);
    await el.updateComplete;
    await (el.querySelector(TAG) as SpiritOrbs).updateComplete;
    expect(vi.getTimerCount()).toBe(1);
    expect(wallet._events?.change?.length).toBe(2);
    host.remove();
    expect(vi.getTimerCount()).toBe(0);
    expect(wallet._events?.change ?? []).toHaveLength(0);
    expect(orbsCollection._events?.add ?? []).toHaveLength(0);
  });
});
