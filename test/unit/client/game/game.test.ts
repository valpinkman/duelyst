import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';
import type {
  BottomBar,
  Game,
  ProfilePreview,
} from '../../../../apps/client/ui/components/game/game';
import * as OLD from '../../fixtures/game-old-templates';

const require = createRequire(import.meta.url);
const LOCALES = '../../../../apps/client/localization/locales/en';

let TAG: string;

/**
 * An element tree as data: tag, attributes, collapsed text. Lit's comments
 * drop out, and so does an empty style attribute, which renders the same as
 * none (jQuery's css() and Lit's style binding leave one or the other).
 */
function shape(node: Node): any {
  if (node.nodeType === 3) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    return text || null;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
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
    children: [...el.childNodes].map(shape).filter((c) => c != null),
  };
}

const shapeOf = (root: Element) => [...root.childNodes].map(shape).filter((c) => c != null);

/** The layout's template, with each child view's root and template put in its region. */
function oldGame(fill: (host: HTMLElement) => void = () => {}) {
  const host = document.createElement('div');
  host.innerHTML = Handlebars.compile(OLD.GAME)({});
  fill(host);
  return shapeOf(host);
}

/** A Marionette view's root as it rendered: `<tag id class>` + its template. */
function view(id: string | null, className: string | null, template: string, data = {}) {
  const el = document.createElement(className === 'li' ? 'li' : 'div');
  if (id) el.id = id;
  if (className && className !== 'li') el.className = className;
  el.innerHTML = Handlebars.compile(template)(data);
  return el;
}

async function mount(props: Partial<Game> = {}) {
  const el = document.createElement(TAG) as Game;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const BAR: BottomBar = {
  mode: 'turn',
  turn: { label: 'Enemy Turn', myTurn: false, enemyTurn: false, finished: false },
  replay: { playing: null, speed: '1.0x', realTime: false },
  controlStyle: '',
};

describe('<duelyst-game> (#103)', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'en',
      resources: {
        en: {
          translation: {
            battle: require(`${LOCALES}/battle.json`),
            game_setup: require(`${LOCALES}/game_setup.json`),
            rank: require(`${LOCALES}/rank.json`),
          },
        },
      },
    });
    Handlebars.registerHelper('localize', (opts: any) =>
      opts && opts.hash ? i18next.t(opts.hash.key, opts.hash) : i18next.t(opts),
    );
    // the helpers the old preview called, standing in for the cosmetics lookup
    Handlebars.registerHelper('profilePortraitImgForId', (id: unknown) => `icons/${id}.png`);
    Handlebars.registerHelper('imageForResourceScale', (path: unknown) =>
      typeof path === 'string' ? path : '',
    );
    Handlebars.registerHelper('compare', () => '');
    ({ TAG } = await import('../../../../apps/client/ui/components/game/game'));
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the old layout template before anything is shown', async () => {
    const el = await mount();
    expect(shapeOf(el)).toEqual(oldGame());
  });

  it('renders the top bar and the bottom bar as a player sees them', async () => {
    const el = await mount({
      topBar: true,
      bottomBar: {
        ...BAR,
        turn: { label: 'End Turn', myTurn: true, enemyTurn: false, finished: true },
        controlStyle: 'transform: translate(10rem, -5rem);',
      },
    });
    const old = oldGame((host) => {
      host.querySelector('#app-game-top-region')!.append(view('app-game-topbar', null, ''));
      const bar = view('app-game-bottombar', null, OLD.BOTTOM_BAR);
      // onRender removed the replay controls for a player
      bar.querySelector('.replay-control')!.remove();
      const submit = bar.querySelector<HTMLElement>('.submit-turn')!;
      submit.querySelector('.turn-type')!.textContent = 'End Turn';
      submit.classList.add('my-turn', 'finished');
      submit.style.transform = 'translate(10rem, -5rem)';
      host.querySelector('#app-game-bottom-region')!.append(bar);
    });
    expect(shapeOf(el)).toEqual(old);
  });

  it('renders the replay controls for a replay', async () => {
    const el = await mount({
      bottomBar: {
        ...BAR,
        mode: 'replay',
        replay: { playing: true, speed: '1.5x', realTime: true },
      },
    });
    const old = oldGame((host) => {
      const bar = view('app-game-bottombar', null, OLD.BOTTOM_BAR);
      bar.querySelector('.submit-turn')!.remove();
      bar.querySelector('.replay-control')!.classList.add('playing');
      bar.querySelector('.control-value')!.textContent = '1.5x';
      host.querySelector('#app-game-bottom-region')!.append(bar);
    });
    // the old template's commented-out speed title is a comment, which shape() drops
    expect(shapeOf(el)).toEqual(old);
    expect(el.querySelector<HTMLInputElement>('#checkbox-real-time-mode')!.checked).toBe(true);
  });

  it('renders no control for a live spectator', async () => {
    const el = await mount({ bottomBar: { ...BAR, mode: 'none' } });
    expect(el.querySelector('#app-game-bottombar')!.children).toHaveLength(0);
  });

  it('renders the mulligan dialog as the old view did, connection rows hidden in single player', async () => {
    const el = await mount({
      chooseHand: { opponentConnected: null, showConfirm: true, confirmVisible: true },
    });
    const old = oldGame((host) => {
      const dialog = view('app-game-choose-hand', 'modal duelyst-modal', OLD.CHOOSE_HAND, {
        maxMulliganCount: 2,
      });
      dialog
        .querySelectorAll<HTMLElement>('.opponent-connecting, .opponent-connected')
        .forEach((row) => (row.style.display = 'none'));
      // _updateOpponentConnection ran anyway: not connected
      dialog.querySelector('.opponent-connecting')!.classList.add('active');
      host.querySelector('#app-game-middle-region')!.append(dialog);
    });
    expect(shapeOf(el)).toEqual(old);
  });

  it('marks the opponent connected or connecting in the hand dialogs', async () => {
    const el = await mount({ chooseHand: { opponentConnected: false }, startingHand: null });
    expect(el.querySelector('.opponent-connecting')!.className).toContain('active');
    expect(el.querySelector('.opponent-connected')!.className).not.toContain('active');
    el.chooseHand = null;
    el.startingHand = { opponentConnected: true };
    await el.updateComplete;
    const old = oldGame((host) => {
      const dialog = view('app-game-starting-hand', 'modal duelyst-modal', OLD.STARTING_HAND);
      dialog.querySelector('.opponent-connected')!.classList.add('active');
      host.querySelector('#app-game-middle-region')!.append(dialog);
    });
    expect(shapeOf(el)).toEqual(old);
  });

  it('hides the confirm button the way setConfirmButtonVisibility did', async () => {
    const el = await mount({ chooseHand: { opponentConnected: null, confirmVisible: false } });
    const button = el.querySelector<HTMLElement>('button.confirm')!;
    expect(button.style.opacity).toBe('0');
    expect(button.style.pointerEvents).toBe('none');
    el.chooseHand = { opponentConnected: null, confirmVisible: true };
    await el.updateComplete;
    expect(button.style.opacity).toBe('');
  });

  it('renders the followup prompt, and drops its buttons in the tutorial', async () => {
    const el = await mount({ followup: { description: 'Choose a Target', showButtons: true } });
    const old = oldGame((host) => {
      host.querySelector('#app-game-followup-region')!.append(
        view('app-followup', 'modal duelyst-modal', OLD.FOLLOWUP, {
          description: 'Choose a Target',
        }),
      );
    });
    expect(shapeOf(el)).toEqual(old);
    el.followup = { description: '', showButtons: false };
    await el.updateComplete;
    expect(el.querySelector('#app-followup .btn-user-cancel')).toBeNull();
    expect(el.querySelector('#app-followup .btn-user-skip')).toBeNull();
    expect(el.querySelector('#app-followup .btn-group')).not.toBeNull();
  });

  it('renders a profile preview with its division and ribbons', async () => {
    const preview: ProfilePreview = {
      username: 'opponent',
      isOpponent: true,
      portrait: 'icons/7.png',
      divisionName: 'GOLD',
      divisionClass: 'gold',
      ladderPosition: 12,
      ribbons: [
        { img: 'ribbons/a.png', description: 'Won a game', count: 1 },
        { img: 'ribbons/b.png', description: 'Won ten', count: 3 },
      ],
    };
    const el = await mount({ preview2: preview });
    const old = oldGame((host) => {
      const root = view(null, 'app-game-player-profile-preview', OLD.PREVIEW, {
        username: 'opponent',
        isOpponent: true,
        portrait_id: 7,
        division_name: 'GOLD',
        division_class: 'gold',
        ladder_position: 12,
      });
      const ribbons = root.querySelector('.ribbons')!;
      ribbons.innerHTML = '';
      for (const [img, description, count] of [
        ['ribbons/a.png', 'Won a game', 1],
        ['ribbons/b.png', 'Won ten', 3],
      ] as const) {
        ribbons.append(
          view(null, 'li', OLD.RIBBON, {
            img_src: img,
            description,
            count,
            show_count: count > 1,
          }),
        );
      }
      host.querySelector('#app-game-player2-region')!.append(root);
    });
    expect(shapeOf(el)).toEqual(old);
  });

  it('renders a preview with no division as the old template did', async () => {
    const el = await mount({
      preview1: {
        username: 'Your Name',
        isOpponent: false,
        portrait: 'icons/1.png',
        divisionName: null,
        divisionClass: null,
        ladderPosition: null,
        ribbons: [],
      },
    });
    const old = oldGame((host) => {
      const root = view(null, 'app-game-player-profile-preview', OLD.PREVIEW, {
        username: 'Your Name',
        portrait_id: 1,
      });
      host.querySelector('#app-game-player1-region')!.append(root);
    });
    expect(shapeOf(el)).toEqual(old);
  });

  it('renders the turn timer and the spectator notice as the old jQuery left them', async () => {
    const el = await mount({
      timer: {
        active: true,
        opponent: true,
        containerStyle: 'transform: translate(1rem, -2rem); width: 80rem;',
        barTransform: 'translateX(100%) scaleX(-0.5)',
      },
      spectator: { shown: true, text: 'buddy is now spectating', count: null },
    });
    const old = oldGame((host) => {
      const container = host.querySelector<HTMLElement>('.timer-container')!;
      container.classList.add('active');
      container.setAttribute('style', 'transform: translate(1rem, -2rem); width: 80rem;');
      const bar = host.querySelector<HTMLElement>('.timer-bar')!;
      bar.classList.add('opponent');
      bar.style.transform = 'translateX(100%) scaleX(-0.5)';
      const notice = host.querySelector<HTMLElement>('#spectator_notification')!;
      notice.style.display = 'block';
      notice.querySelector('.message')!.textContent = 'buddy is now spectating';
    });
    expect(shapeOf(el)).toEqual(old);

    el.spectator = { shown: true, text: '', count: 2 };
    await el.updateComplete;
    const message = el.querySelector('#spectator_notification .message')!;
    expect(message.querySelector('i.fa.fa-eye')).not.toBeNull();
    expect(message.textContent!.trim()).toBe('2');
  });

  it('dispatches its events, bubbling', async () => {
    const el = await mount({
      chooseHand: { opponentConnected: null },
      bottomBar: { ...BAR },
    });
    const heard: Array<[string, unknown]> = [];
    const types = [
      'game-submit-turn',
      'game-submit-turn-hover',
      'game-choose-hand-confirm',
      'game-replay-pause',
      'game-replay-play',
      'game-replay-speed',
      'game-replay-real-time',
    ];
    for (const type of types) {
      document.body.addEventListener(type, (e) => heard.push([type, (e as CustomEvent).detail]));
    }
    const submit = el.querySelector<HTMLElement>('.submit-turn')!;
    submit.click();
    submit.dispatchEvent(new Event('mouseenter'));
    submit.dispatchEvent(new Event('mouseleave'));
    el.querySelector<HTMLElement>('button.confirm')!.click();

    el.bottomBar = { ...BAR, mode: 'replay' };
    await el.updateComplete;
    el.querySelector<HTMLElement>('.control-type-pause')!.click();
    el.querySelector<HTMLElement>('.control-type-play')!.click();
    el.querySelector<HTMLElement>('.control-type-speed')!.click();
    const box = el.querySelector<HTMLInputElement>('#checkbox-real-time-mode')!;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));

    expect(heard).toEqual([
      ['game-submit-turn', {}],
      ['game-submit-turn-hover', { over: true }],
      ['game-submit-turn-hover', { over: false }],
      ['game-choose-hand-confirm', {}],
      ['game-replay-pause', {}],
      ['game-replay-play', {}],
      ['game-replay-speed', {}],
      ['game-replay-real-time', { checked: true }],
    ]);
  });

  it('keeps nodes it did not render in its region divs (the shell regions)', async () => {
    const el = await mount({ preview1: null });
    const region = el.querySelector('#app-game-player1-region')!;
    const panel = document.createElement('div');
    panel.id = 'app-game-player1';
    region.appendChild(panel);
    el.preview1 = {
      username: 'me',
      isOpponent: false,
      portrait: 'p.png',
      divisionName: null,
      divisionClass: null,
      ladderPosition: null,
      ribbons: [],
    };
    await el.updateComplete;
    el.preview1 = null;
    el.topBar = true;
    await el.updateComplete;
    expect(region.querySelector('#app-game-player1')).toBe(panel);
    expect(region.querySelector('.app-game-player-profile-preview')).toBeNull();
  });

  it('renders synchronously with renderNow(), and leaves nothing when removed', async () => {
    const el = document.createElement(TAG) as Game;
    document.body.appendChild(el);
    el.renderNow();
    expect(el.querySelector('#app-game-custom-overlay-region')).not.toBeNull();
    const spy = vi.fn();
    el.addEventListener('game-submit-turn', spy);
    el.remove();
    expect(el.isConnected).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
