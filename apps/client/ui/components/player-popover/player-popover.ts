/*
 * <duelyst-player-popover>: the popover on a general's portrait in a game
 * (issue #94, docs/BACKBONE_REMOVAL_PLAN.md §3.4). On my general it is the
 * emote picker - categories, pages of emotes, the always-visible text emotes;
 * on the opponent's it is the Mute menu. Both show an emote bubble when one is
 * sent or received. Mounted by apps/client/ui/shells/my_player_popover_shell.ts
 * and opponent_player_popover_shell.ts.
 *
 * Properties in, events out: the shells build the emote lists from the
 * inventory and shop managers (./emote-lists.ts) and own the sends, buys,
 * received emotes, mute and sounds. The element owns what is purely on screen:
 * whether the options are open (and closing them on a click anywhere else in
 * the game), which category and page show, and the emote bubble with its
 * pop-in, its EMOTE_DURATION and its fade out. User actions leave as bubbling
 * DOM events:
 *
 *   emote-select  detail { id, saleId, salePrice }   (a usable or purchasable
 *                 emote, or an option)
 *   emote-page    (no detail)     (a category or page arrow was clicked)
 *
 * The markup is what the Marionette layouts, their emotes-list composites and
 * emote item views rendered, because styles/layouts/game.scss selects on it:
 * `.emote-region` holding the bubble, then `.player-popover-container` holding
 * region divs that each hold an `.emotes-list` of `.btn.emote` rows.
 */
import { LitElement, html, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
// CommonJS module.exports: tsc sees no default export, the bundler and vitest
// both hand a default import its module.exports (§3.4)
// @ts-expect-error -- CommonJS module.exports, see above
import CONFIG from '@duelyst/common/config';
import RSX from '@duelyst/data/resources';
import type { EmoteCategory, EmoteEntry } from './emote-lists';

export type { EmoteCategory, EmoteEntry } from './emote-lists';

export const TAG = 'duelyst-player-popover';

// the old animateIn (cssClassAnimation) added `active` this long after insert
const POP_IN_MS = 30;

interface Bubble {
  key: number;
  entry: EmoteEntry;
  active: boolean;
}

function imageForScale(path: string | null | undefined) {
  if (typeof path !== 'string') return '';
  return RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS);
}

export class PlayerPopover extends LitElement {
  static properties = {
    mine: { attribute: false },
    categories: { attribute: false },
    emotesByCategory: { attribute: false },
    textEmotes: { attribute: false },
    options: { attribute: false },
    _open: { state: true },
    _categoryId: { state: true },
    _pageIndex: { state: true },
    _bubble: { state: true },
    _leaving: { state: true },
  };

  /** my general's popover (the emote picker) rather than the opponent's */
  declare mine: boolean;
  declare categories: EmoteCategory[];
  declare emotesByCategory: Record<string, EmoteEntry[]>;
  /** the default text-only emotes, always visible under the pages */
  declare textEmotes: EmoteEntry[];
  /** the opponent popover's list (Mute) */
  declare options: EmoteEntry[];

  declare _open: boolean;
  declare _categoryId: any;
  declare _pageIndex: number | null;
  declare _bubble: Bubble | null;
  declare _leaving: Bubble[];

  #bubbleKey = 0;
  #emoteTimer: ReturnType<typeof setTimeout> | null = null;
  #popInTimer: ReturnType<typeof setTimeout> | null = null;
  #listenTimer: ReturnType<typeof setTimeout> | null = null;
  #listening: Element[] = [];
  #onClickAnywhere = (event: Event) => {
    const target = event.target as Node | null;
    // close on a click anywhere but this popover
    if (target !== this && !(target != null && this.contains(target))) this.hideOptions();
  };

  constructor() {
    super();
    this.mine = false;
    this.categories = [];
    this.emotesByCategory = {};
    this.textEmotes = [];
    this.options = [];
    this._open = false;
    this._categoryId = null;
    this._pageIndex = null;
    this._bubble = null;
    this._leaving = [];
  }

  // light DOM (§3.1): the Bootstrap-importing SCSS keeps applying
  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.hideOptions();
    this.#clearEmoteTimers();
    this._bubble = null;
    this._leaving = [];
  }

  /* region OPTIONS */

  get isShowingOptions() {
    return this._open;
  }

  showOptions() {
    if (this._open) return;
    this._open = true;
    // defer the click-anywhere listener so the click that opened us is not it
    this.#listenTimer = setTimeout(() => {
      this.#listenTimer = null;
      if (!this._open) return;
      this.#listening = [
        ...document.querySelectorAll(CONFIG.GAME_SELECTOR + ', ' + CONFIG.GAMECANVAS_SELECTOR),
      ];
      for (const el of this.#listening) el.addEventListener('click', this.#onClickAnywhere);
    }, 0);
  }

  hideOptions() {
    if (this.#listenTimer != null) {
      clearTimeout(this.#listenTimer);
      this.#listenTimer = null;
    }
    for (const el of this.#listening) el.removeEventListener('click', this.#onClickAnywhere);
    this.#listening = [];
    this._open = false;
  }

  /* endregion OPTIONS */

  /* region EMOTE BUBBLE */

  /** the emote currently in the bubble, or null */
  get shownEmote(): EmoteEntry | null {
    return this._bubble ? this._bubble.entry : null;
  }

  /**
   * Shows an emote in the bubble for EMOTE_DURATION, closing the options, as
   * the old layout's showEmote did. A null entry (an unknown or disabled
   * emote) only stops the current one and closes the options.
   */
  showEmote(entry: EmoteEntry | null) {
    this.stopShowingEmote();
    this.hideOptions();
    if (entry == null) return;

    const bubble: Bubble = { key: ++this.#bubbleKey, entry, active: false };
    this._bubble = bubble;
    this.#popInTimer = setTimeout(() => {
      this.#popInTimer = null;
      if (this._bubble === bubble) this._bubble = { ...bubble, active: true };
    }, POP_IN_MS);
    this.#emoteTimer = setTimeout(() => this.stopShowingEmote(), CONFIG.EMOTE_DURATION * 1000.0);
  }

  /** Fades the bubble out, if one is showing (the old region's fadeOut). */
  stopShowingEmote() {
    const bubble = this._bubble;
    this.#clearEmoteTimers();
    if (bubble == null) return;
    this._bubble = null;

    const ms = CONFIG.VIEW_TRANSITION_DURATION * 1000.0;
    if (!(ms > 0) || !this.isConnected) return;
    this._leaving = [...this._leaving, bubble];
    this.updateComplete.then(() => {
      const el = this.querySelector<HTMLElement>(`[data-bubble="${bubble.key}"]`);
      const done = () => {
        this._leaving = this._leaving.filter((b) => b !== bubble);
      };
      if (el == null || typeof el.animate !== 'function') return done();
      const animation = el.animate([{ opacity: 1.0 }, { opacity: 0.0 }], {
        duration: ms,
        fill: 'forwards',
      });
      animation.onfinish = done;
      animation.oncancel = done;
    });
  }

  #clearEmoteTimers() {
    if (this.#emoteTimer != null) clearTimeout(this.#emoteTimer);
    if (this.#popInTimer != null) clearTimeout(this.#popInTimer);
    this.#emoteTimer = null;
    this.#popInTimer = null;
  }

  /* endregion EMOTE BUBBLE */

  /* region CATEGORIES AND PAGES */

  get categoryId() {
    return this._categoryId;
  }

  get pageIndex() {
    return this._pageIndex;
  }

  #emotesIn(categoryId: any): EmoteEntry[] {
    return (this.emotesByCategory && this.emotesByCategory[categoryId]) || [];
  }

  #pagesIn(categoryId: any) {
    return Math.ceil(this.#emotesIn(categoryId).length / CONFIG.MAX_EMOTES_PER_PAGE);
  }

  /** Shows a page of a category, the page clamped to the category's pages. */
  setCategory(categoryId: any, pageIndex?: number | null) {
    if (this._categoryId !== categoryId) {
      this._categoryId = categoryId;
      this._pageIndex = null;
    }
    const pages = this.#pagesIn(categoryId);
    const page = Math.max(0, Math.min(pages - 1, pageIndex == null ? 0 : pageIndex));
    if (this._pageIndex !== page) this._pageIndex = page;
  }

  #categoryIndex(categoryId: any) {
    return this.categories.findIndex((c) => c.id === categoryId);
  }

  /** The next page, rolling into the next category with emotes. */
  showNextPage() {
    const tried: any[] = [];
    let categoryId = this._categoryId;
    let page = (this._pageIndex ?? 0) + 1;
    for (;;) {
      if (page > this.#pagesIn(categoryId) - 1) {
        const index = this.#categoryIndex(categoryId);
        categoryId = this.categories[(index + 1) % this.categories.length].id;
        page = 0;
      }
      if (this.#emotesIn(categoryId).length > 0) return this.setCategory(categoryId, page);
      // skip categories with no emotes, giving up once each was tried
      if (tried.includes(categoryId)) return;
      tried.push(categoryId);
      page += 1;
    }
  }

  /** The previous page, rolling into the last page of the previous category with emotes. */
  showPreviousPage() {
    const tried: any[] = [];
    let categoryId = this._categoryId;
    let page = (this._pageIndex ?? 0) - 1;
    for (;;) {
      if (page < 0) {
        const index = this.#categoryIndex(categoryId);
        categoryId = this.categories[index - 1 < 0 ? this.categories.length - 1 : index - 1].id;
        page = this.#pagesIn(categoryId) - 1;
      }
      if (this.#emotesIn(categoryId).length > 0) return this.setCategory(categoryId, page);
      // skip categories with no emotes, giving up once each was tried (the
      // old layout recursed forever when every category was empty)
      if (tried.includes(categoryId)) return;
      tried.push(categoryId);
      page -= 1;
    }
  }

  /* endregion CATEGORIES AND PAGES */

  /* region EVENTS */

  #emit(name: string, detail?: any) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  #onSelect(entry: EmoteEntry) {
    if (entry.canUse || entry.canPurchase) {
      this.#emit('emote-select', {
        id: entry.id,
        saleId: entry.saleId,
        salePrice: entry.salePrice,
      });
    }
  }

  #onCategory(categoryId: any) {
    this.#emit('emote-page');
    this.setCategory(categoryId);
  }

  #onNext() {
    this.#emit('emote-page');
    this.showNextPage();
  }

  #onPrevious() {
    this.#emit('emote-page');
    this.showPreviousPage();
  }

  /* endregion EVENTS */

  /* region RENDER */

  #renderContent(entry: EmoteEntry) {
    if (!entry.img) return html`<div class="emote-title">${entry.title}</div>`;
    return html`${
        entry.saleId
          ? html`<div class="sale-badge"><span> ${entry.saleDiscountPercent}% Off!</span></div>`
          : nothing
      }<img class="emote-img" src=${imageForScale(entry.img)} />`;
  }

  #usability(entry: EmoteEntry) {
    if (entry.canPurchase) return ' purchasable';
    return entry.canUse ? '' : ' disabled';
  }

  #renderEmote(entry: EmoteEntry) {
    return html`<div
      class="btn emote${this.#usability(entry)}"
      @click=${() => this.#onSelect(entry)}
    >
      ${this.#renderContent(entry)}
    </div>`;
  }

  #renderList(entries: EmoteEntry[]) {
    return html`<div class="emotes-list">
      ${repeat(
        entries || [],
        (e) => e.id,
        (e) => this.#renderEmote(e),
      )}
    </div>`;
  }

  #renderBubble(bubble: Bubble) {
    return html`<div
      class="btn emote${bubble.active ? ' active' : ''}"
      data-bubble=${bubble.key}
      @click=${() => {
        // a click on the bubble dismisses it; a fading one ignores clicks
        if (this._bubble?.key === bubble.key) this.stopShowingEmote();
      }}
    >
      ${this.#renderContent(bubble.entry)}
    </div>`;
  }

  #renderPage() {
    if (this._categoryId == null || this._pageIndex == null) return nothing;
    const start = this._pageIndex * CONFIG.MAX_EMOTES_PER_PAGE;
    return this.#renderList(
      this.#emotesIn(this._categoryId).slice(start, start + CONFIG.MAX_EMOTES_PER_PAGE),
    );
  }

  #renderCategory(category: EmoteCategory) {
    const classes =
      'btn btn-clean emote-category' +
      (category.id === this._categoryId ? ' active' : '') +
      (this.#emotesIn(category.id).length === 0 ? ' disabled' : '');
    return html`<button
      class=${classes}
      data-categoryid=${category.id}
      @click=${() => this.#onCategory(category.id)}
    >
      ${category.name}
    </button>`;
  }

  #renderMine() {
    return html`<div class="emotes-categories btn-group">
        ${this.categories.map((c) => this.#renderCategory(c))}
      </div>
      <div class="emotes-list-controls">
        <button class="btn btn-clean previous-page" @click=${() => this.#onPrevious()}>
          <span class="fa fa-angle-double-left"></span>
        </button>
        <button class="btn btn-clean next-page" @click=${() => this.#onNext()}>
          <span class="fa fa-angle-double-right"></span>
        </button>
      </div>
      <div class="emotes-list-container">
        <div class="emotes-list-region">${this.#renderPage()}</div>
      </div>
      <div class="emotes-text-list-region">${this.#renderList(this.textEmotes)}</div>`;
  }

  #renderOpponent() {
    return html`<div class="emotes-list-region">${this.#renderList(this.options)}</div>`;
  }

  render() {
    const bubbles = this._bubble ? [...this._leaving, this._bubble] : this._leaving;
    return html`<div class="emote-region">
        ${repeat(
          bubbles,
          (b) => b.key,
          (b) => this.#renderBubble(b),
        )}
      </div>
      <div class="player-popover-container${this._open ? ' active' : ''}">
        ${this.mine ? this.#renderMine() : this.#renderOpponent()}
      </div>`;
  }

  /* endregion RENDER */
}

if (!customElements.get(TAG)) customElements.define(TAG, PlayerPopover);
