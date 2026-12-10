import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  EmoteEntry,
  PlayerPopover,
} from '../../../../apps/client/ui/components/player-popover/player-popover';

let TAG: string;
let CONFIG: any;

const row = (id: number, extra: Partial<EmoteEntry> = {}): EmoteEntry => ({
  id,
  img: `resources/emotes/${id}.png`,
  title: `Emote ${id}`,
  canUse: true,
  canPurchase: false,
  ...extra,
});

const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => row(from + i));

const CATEGORIES = [
  { id: 0, name: 'Default' },
  { id: 1, name: 'Faction' },
  { id: 2, name: 'Empty' },
  { id: 3, name: 'Other' },
];

async function mount(props: Partial<PlayerPopover> = {}) {
  const el = document.createElement(TAG) as PlayerPopover;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

async function mine(extra: Partial<PlayerPopover> = {}) {
  const el = await mount({
    mine: true,
    categories: CATEGORIES,
    // 14 defaults: two pages of 12
    emotesByCategory: { 0: rows(100, 14), 1: rows(200, 3), 2: [], 3: rows(300, 1) },
    textEmotes: [row(1, { img: null, title: 'Hello' }), row(2, { img: null, title: 'GG' })],
    ...extra,
  });
  el.setCategory(0);
  await el.updateComplete;
  return el;
}

function captured(el: Element, name: string) {
  const seen: any[] = [];
  el.addEventListener(name, (e) => seen.push((e as CustomEvent).detail));
  return seen;
}

const text = (el: Element | null) => (el ? el.textContent!.replace(/\s+/g, ' ').trim() : null);
const pageIds = (el: Element) =>
  [...el.querySelectorAll('.emotes-list-region .emote img')].map((img) =>
    Number(/(\d+)\.png/.exec(img.getAttribute('src')!)![1]),
  );

describe('<duelyst-player-popover>', () => {
  beforeAll(async () => {
    ({ TAG } = await import('../../../../apps/client/ui/components/player-popover/player-popover'));
    CONFIG = ((await import('@duelyst/common/config')) as any).default;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('renders my popover with the markup game.scss selects on', async () => {
    const el = await mine();
    expect(el.querySelector(':scope > .emote-region')).not.toBeNull();
    const container = el.querySelector(':scope > .player-popover-container')!;
    expect(container.classList.contains('active')).toBe(false);
    const buttons = [...container.querySelectorAll('.emotes-categories.btn-group > button')];
    expect(buttons.map((b) => text(b))).toEqual(['Default', 'Faction', 'Empty', 'Other']);
    expect(buttons[0].className).toBe('btn btn-clean emote-category active');
    expect(buttons[2].className).toBe('btn btn-clean emote-category disabled');
    expect(buttons[1].getAttribute('data-categoryid')).toBe('1');
    expect(
      container.querySelector('.emotes-list-controls > .previous-page > .fa-angle-double-left'),
    ).not.toBeNull();
    expect(
      container.querySelector('.emotes-list-controls > .next-page > .fa-angle-double-right'),
    ).not.toBeNull();
    const page = container.querySelector(
      '.emotes-list-container > .emotes-list-region > .emotes-list',
    )!;
    expect(page.querySelectorAll(':scope > .btn.emote > img.emote-img')).toHaveLength(12);
    const textList = container.querySelector('.emotes-text-list-region > .emotes-list')!;
    expect([...textList.querySelectorAll('.emote > .emote-title')].map(text)).toEqual([
      'Hello',
      'GG',
    ]);
  });

  it('renders the opponent popover as one list of options', async () => {
    const el = await mount({ options: [row(0, { img: null, title: 'Mute' })] });
    const container = el.querySelector(':scope > .player-popover-container')!;
    expect(container.querySelector('.emotes-categories')).toBeNull();
    expect(
      text(container.querySelector(':scope > .emotes-list-region > .emotes-list > .btn.emote')),
    ).toBe('Mute');
  });

  it('marks purchasable and unusable emotes, with a sale badge', async () => {
    const el = await mine({
      emotesByCategory: {
        0: [
          row(1, { canPurchase: true, saleId: 's1', saleDiscountPercent: 25 }),
          row(2, { canUse: false }),
          row(3),
        ],
      },
    });
    const emotes = [...el.querySelectorAll('.emotes-list-region .emote')];
    expect(emotes.map((e) => e.className)).toEqual([
      'btn emote purchasable',
      'btn emote disabled',
      'btn emote',
    ]);
    expect(text(emotes[0].querySelector('.sale-badge > span'))).toBe('25% Off!');
    expect(emotes[1].querySelector('.sale-badge')).toBeNull();
  });

  it('emits emote-select for usable and purchasable emotes only', async () => {
    const el = await mine({
      emotesByCategory: {
        0: [row(1, { canPurchase: true, saleId: 's1', salePrice: 50 }), row(2, { canUse: false })],
      },
    });
    const seen = captured(el, 'emote-select');
    const emotes = el.querySelectorAll<HTMLElement>('.emotes-list-region .emote');
    emotes[0].click();
    emotes[1].click();
    el.querySelector<HTMLElement>('.emotes-text-list-region .emote')!.click();
    expect(seen).toEqual([
      { id: 1, saleId: 's1', salePrice: 50 },
      { id: 1, saleId: undefined, salePrice: undefined },
    ]);
  });

  it('pages through a category and rolls into the next, skipping empty ones', async () => {
    const el = await mine();
    const pages = captured(el, 'emote-page');
    expect(pageIds(el)).toEqual(rows(100, 12).map((r) => r.id));

    el.querySelector<HTMLElement>('.next-page')!.click();
    await el.updateComplete;
    expect([el.categoryId, el.pageIndex]).toEqual([0, 1]);
    expect(pageIds(el)).toEqual([112, 113]);

    el.querySelector<HTMLElement>('.next-page')!.click();
    await el.updateComplete;
    expect([el.categoryId, el.pageIndex]).toEqual([1, 0]);

    // Faction -> Empty (skipped) -> Other
    el.showNextPage();
    await el.updateComplete;
    expect([el.categoryId, el.pageIndex]).toEqual([3, 0]);
    expect(pageIds(el)).toEqual([300]);

    // and back: Other -> Empty (skipped) -> Faction
    el.querySelector<HTMLElement>('.previous-page')!.click();
    await el.updateComplete;
    expect([el.categoryId, el.pageIndex]).toEqual([1, 0]);

    // Faction -> the last page of Default
    el.showPreviousPage();
    expect([el.categoryId, el.pageIndex]).toEqual([0, 1]);
    // rolling over the ends
    el.setCategory(3);
    el.showNextPage();
    expect([el.categoryId, el.pageIndex]).toEqual([0, 0]);
    el.showPreviousPage();
    expect([el.categoryId, el.pageIndex]).toEqual([3, 0]);
    // one per click on an arrow (for the sound), none for the API calls
    expect(pages).toHaveLength(3);
  });

  it('shows a category on click, even an empty one, as the old buttons did', async () => {
    const el = await mine();
    const pages = captured(el, 'emote-page');
    el.querySelectorAll<HTMLElement>('.emote-category')[2].click();
    await el.updateComplete;
    expect(el.categoryId).toBe(2);
    expect(el.querySelectorAll('.emotes-list-region .emote')).toHaveLength(0);
    expect(el.querySelectorAll('.emote-category')[2].className).toContain('active');
    expect(pages).toHaveLength(1);
  });

  it('stops when every category is empty instead of recursing', async () => {
    const el = await mine({ emotesByCategory: { 0: [], 1: [], 2: [], 3: [] } });
    el.showNextPage();
    el.showPreviousPage();
    expect(el.categoryId).toBe(0);
  });

  it('opens and closes the options, closing on a click elsewhere in the game', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="app-game"></div><div id="app-gamecanvas"></div>';
    const el = document.createElement(TAG) as PlayerPopover;
    el.mine = true;
    el.categories = CATEGORIES;
    document.getElementById('app-game')!.appendChild(el);
    await el.updateComplete;
    const container = () => el.querySelector('.player-popover-container')!;

    el.showOptions();
    await el.updateComplete;
    expect(el.isShowingOptions).toBe(true);
    expect(container().classList.contains('active')).toBe(true);

    // the click that opened it is not the one that closes it
    document.getElementById('app-gamecanvas')!.click();
    expect(el.isShowingOptions).toBe(true);
    vi.advanceTimersByTime(0);

    // a click inside the popover keeps it open
    el.querySelector<HTMLElement>('.emote-category')!.click();
    expect(el.isShowingOptions).toBe(true);

    document.getElementById('app-gamecanvas')!.click();
    await el.updateComplete;
    expect(el.isShowingOptions).toBe(false);
    expect(container().classList.contains('active')).toBe(false);

    // and once closed it no longer listens
    const hide = vi.spyOn(el, 'hideOptions');
    document.getElementById('app-game')!.click();
    expect(hide).not.toHaveBeenCalled();
  });

  it('shows an emote bubble that pops in, closes the options and goes after EMOTE_DURATION', async () => {
    vi.useFakeTimers();
    const el = await mine();
    el.showOptions();
    el.showEmote(row(7, { img: null, title: 'Well played' }));
    await el.updateComplete;
    expect(el.isShowingOptions).toBe(false);
    const bubble = () => el.querySelector<HTMLElement>(':scope > .emote-region > .btn.emote');
    expect(text(bubble()!.querySelector('.emote-title'))).toBe('Well played');
    expect(bubble()!.className).toBe('btn emote');

    vi.advanceTimersByTime(30);
    await el.updateComplete;
    expect(bubble()!.className).toBe('btn emote active');

    vi.advanceTimersByTime(CONFIG.EMOTE_DURATION * 1000 - 30);
    await el.updateComplete;
    expect(el.shownEmote).toBeNull();
  });

  it('fades a dismissed bubble out before removing it, the new one after it', async () => {
    const finish: (() => void)[] = [];
    const animate = vi.fn(function (this: HTMLElement, ..._args: any[]) {
      const animation: any = {};
      finish.push(() => animation.onfinish());
      return animation;
    });
    (HTMLElement.prototype as any).animate = animate;
    try {
      const el = await mine();
      el.showEmote(row(7));
      await el.updateComplete;
      el.showEmote(row(8));
      await el.updateComplete;
      await el.updateComplete;
      const ids = () =>
        [...el.querySelectorAll('.emote-region > .emote img')].map((i) => i.getAttribute('src'));
      expect(ids()).toEqual(['resources/emotes/7.png', 'resources/emotes/8.png']);
      expect(animate).toHaveBeenCalledTimes(1);
      expect(animate.mock.calls[0][1]).toMatchObject({
        duration: CONFIG.VIEW_TRANSITION_DURATION * 1000,
      });

      finish[0]();
      await el.updateComplete;
      expect(ids()).toEqual(['resources/emotes/8.png']);

      // a click on the bubble dismisses it
      el.querySelector<HTMLElement>('.emote-region > .emote')!.click();
      expect(el.shownEmote).toBeNull();
    } finally {
      delete (HTMLElement.prototype as any).animate;
    }
  });

  it('a null emote only stops the current one and closes the options', async () => {
    const el = await mine();
    el.showEmote(row(7));
    el.showOptions();
    el.showEmote(null);
    expect(el.shownEmote).toBeNull();
    expect(el.isShowingOptions).toBe(false);
  });

  it('leaves no timer or listener behind when removed', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="app-game"></div>';
    const game = document.getElementById('app-game')!;
    const el = document.createElement(TAG) as PlayerPopover;
    game.appendChild(el);
    await el.updateComplete;
    el.showOptions();
    vi.advanceTimersByTime(0);
    el.showEmote(row(7));
    el.showOptions();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    const hide = vi.spyOn(el, 'hideOptions');
    game.click();
    expect(hide).not.toHaveBeenCalled();
    expect(el.shownEmote).toBeNull();
  });
});
