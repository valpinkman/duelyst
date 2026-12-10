import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';
import type { GamePlayer } from '../../../../apps/client/ui/components/game-player/game-player';

const require = createRequire(import.meta.url);
const LOCALES = '../../../../apps/client/localization/locales/en';

/*
 * The template views/layouts/game_player.ts rendered (deleted in #99),
 * verbatim, less its `.popover-region`, which the shell now renders after the
 * element. game.scss selects on this markup, so the element is held to it.
 */
const OLD =
  '<div class="background"></div>\n<div class="user-details">\n    <div class="user-name"></div>\n    <div class="user-rank hide">?</div>\n</div>\n<div class="hand">\n    <div class="hand-icon uppercase">{{localize \'battle.hand_indicator_label\'}}</div>\n    <div class="hand-count">\n        <span class="hand-count-current">0</span> / <span class="hand-count-max">0</span>\n    </div>\n</div>\n<div class="deck">\n    <div class="deck-icon uppercase">{{localize \'battle.deck_indicator_label\'}}</div>\n    <div class="deck-count">\n        <span class="deck-count-current">0</span> / <span class="deck-count-max">0</span>\n    </div>\n</div>\n<div class="mana">\n    <div class="mana-icons"></div>\n    <div class="mana-count">\n\t    <span class="mana-count-current">0</span> / <span class="mana-count-max">0</span>\n\t\t</div>\n</div>\n<div class="general-portrait">\n    <div class="general-portrait-image" style="background-image: url({{imageForResourceScale (generalPortraitHexImageForGeneralId generalId)}})"></div>\n    <div class="general-hp"></div>\n</div>\n<div class="connection-status"></div>\n';

let TAG: string;

/** An element tree as data: tag, attributes, collapsed text. Lit's comments drop out. */
function shape(node: Node): any {
  if (node.nodeType === 3) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    return text || null;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const attrs = Object.fromEntries(
    [...el.attributes].map((a) => [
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
    children: [...el.childNodes].map(shape).filter((c) => c != null),
  };
}

/** The old template, then what the layout's binds did to it with jQuery. */
function oldShape(bind: (host: HTMLElement) => void = () => {}, portraitId?: string) {
  const host = document.createElement('div');
  host.innerHTML = Handlebars.compile(OLD)({ generalId: portraitId });
  bind(host);
  return [...host.childNodes].map(shape).filter((c) => c != null);
}

const newShape = (el: Element) => [...el.childNodes].map(shape).filter((c) => c != null);

async function mount(props: Partial<GamePlayer> = {}) {
  const el = document.createElement(TAG) as GamePlayer;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const set = (host: HTMLElement, selector: string, text: string) => {
  host.querySelector(selector)!.textContent = text;
};

describe('<duelyst-game-player> (#99)', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'en',
      resources: { en: { translation: { battle: require(`${LOCALES}/battle.json`) } } },
    });
    Handlebars.registerHelper('localize', (key: string) => i18next.t(key));
    // the helpers the old template called, standing in for the card lookup
    Handlebars.registerHelper('generalPortraitHexImageForGeneralId', (id: unknown) =>
      id === 'f1' ? 'resources/generals/general_portrait_image_hex_f1.png' : undefined,
    );
    Handlebars.registerHelper('imageForResourceScale', (path: unknown) =>
      typeof path === 'string' ? path : '',
    );
    ({ TAG } = await import('../../../../apps/client/ui/components/game-player/game-player'));
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the old template before anything is bound', async () => {
    const el = await mount({ connection: { connected: false, message: '' } });
    const old = oldShape((host) => {
      // the old onRender ran onResize, whose css('transform', '') left this
      host.querySelector('.deck')!.setAttribute('style', '');
      // the old .connection-status started with no message attribute
      host.querySelector('.connection-status')!.setAttribute('data-status-msg', '');
    });
    expect(newShape(el)).toEqual(old);
  });

  it('renders what the binds wrote, for a bound opponent panel', async () => {
    const el = await mount({
      username: 'opponent',
      handCount: 5,
      handMax: 6,
      deckCount: 34,
      deckMax: 40,
      manaCount: 2,
      manaMax: 2,
      manaIcons: [
        { inactive: false, empty: false, select: false, invalid: false },
        { inactive: true, empty: false, select: false, invalid: false },
      ],
      hp: 25,
      connection: { connected: true, message: 'connected' },
    });
    const old = oldShape((host) => {
      host.querySelector('.deck')!.setAttribute('style', '');
      set(host, '.user-name', 'opponent');
      set(host, '.hand-count-current', '5');
      set(host, '.hand-count-max', '6');
      set(host, '.deck-count-current', '34');
      set(host, '.deck-count-max', '40');
      set(host, '.mana-count-current', '2');
      set(host, '.mana-count-max', '2');
      host.querySelector('.mana-icons')!.innerHTML =
        "<div class='mana-icon'></div><div class='mana-icon inactive'></div>";
      set(host, '.general-hp', '25');
      const status = host.querySelector('.connection-status')!;
      status.classList.add('connected');
      status.setAttribute('data-status-msg', 'connected');
    });
    expect(newShape(el)).toEqual(old);
  });

  it("renders the general's portrait as the old template did", async () => {
    const el = await mount({
      portrait: 'resources/generals/general_portrait_image_hex_f1.png',
      connection: { connected: false, message: '' },
    });
    const old = oldShape((host) => {
      host.querySelector('.deck')!.setAttribute('style', '');
      host.querySelector('.connection-status')!.setAttribute('data-status-msg', '');
    }, 'f1');
    expect(newShape(el)).toEqual(old);
    expect(el.querySelector('.general-portrait-image')!.getAttribute('style')).toBe(
      'background-image: url(resources/generals/general_portrait_image_hex_f1.png)',
    );
  });

  it('leaves no whitespace between the mana icons, as jQuery appended them', async () => {
    const el = await mount({
      manaIcons: Array.from({ length: 3 }, () => ({
        inactive: false,
        empty: false,
        select: true,
        invalid: false,
      })),
    });
    const icons = el.querySelector('.mana-icons')!;
    expect(icons.children).toHaveLength(3);
    expect([...icons.childNodes].some((n) => n.nodeType === 3 && n.textContent !== '')).toBe(false);
    expect(icons.children[0].className).toBe('mana-icon select');
  });

  it('drops the rank outside ranked games and the status where it does not apply', async () => {
    const el = await mount({ showRank: false, connection: null });
    expect(el.querySelector('.user-rank')).toBeNull();
    expect(el.querySelector('.connection-status')).toBeNull();
    el.showRank = true;
    el.rank = 12;
    await el.updateComplete;
    expect(el.querySelector('.user-rank.hide')!.textContent).toBe('12');
  });

  it('moves my deck count with deckTransform and back', async () => {
    const el = await mount({ deckTransform: 'translate(10rem, 20rem)' });
    const deck = el.querySelector<HTMLElement>('.deck')!;
    expect(deck.getAttribute('style')).toMatch(/^transform: ?translate\(10rem, 20rem\);?$/);
    el.deckTransform = '';
    await el.updateComplete;
    expect(deck.getAttribute('style')).not.toContain('transform');
  });

  it('updates in place and keeps nothing when removed', async () => {
    const el = await mount({ hp: 25 });
    const hp = el.querySelector('.general-hp');
    el.hp = 19;
    await el.updateComplete;
    expect(el.querySelector('.general-hp')).toBe(hp);
    expect(hp!.textContent).toBe('19');
    el.remove();
    expect(el.isConnected).toBe(false);
  });
});
