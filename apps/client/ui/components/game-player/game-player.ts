/*
 * <duelyst-game-player>: a player's panel in a game (issue #99,
 * docs/BACKBONE_REMOVAL_PLAN.md §3.4) - name and rank, hand and deck counts,
 * mana count and icons, the general's portrait and HP, and the opponent's
 * connection status. Mounted by apps/client/ui/shells/game_player_shell.ts,
 * once per player.
 *
 * Properties in, nothing out: the shell reads the game session, the game
 * layer's events, Firebase and the network manager, and sets these; it also
 * keeps the portrait's click and hover, which it delegates on its own root.
 * The element is `display: contents` (styles/layouts/game.scss), and renders
 * the markup the Marionette layout's template did, because game.scss selects
 * on it: `.background`, `.user-details`, `.hand`, `.deck`, `.mana`,
 * `.general-portrait` and `.connection-status`, in that order. The shell's
 * `.popover-region` follows the element.
 */
import { LitElement, html, nothing } from 'lit';
import i18next from 'i18next';
import { manaIconClass, type ManaIcon } from './mana-icons';

export type { ManaIcon } from './mana-icons';

export const TAG = 'duelyst-game-player';

export interface ConnectionStatus {
  connected: boolean;
  /** the tooltip game.scss shows from `data-status-msg` */
  message: string;
}

type Count = number | string;

export class GamePlayer extends LitElement {
  static properties = {
    username: { attribute: false },
    showRank: { attribute: false },
    rank: { attribute: false },
    handCount: { attribute: false },
    handMax: { attribute: false },
    deckCount: { attribute: false },
    deckMax: { attribute: false },
    deckTransform: { attribute: false },
    manaCount: { attribute: false },
    manaMax: { attribute: false },
    manaIcons: { attribute: false },
    portrait: { attribute: false },
    hp: { attribute: false },
    connection: { attribute: false },
  };

  declare username: string;
  /** ranked games only; the rank stays `hide` (game.scss), as it always was */
  declare showRank: boolean;
  declare rank: Count;
  declare handCount: Count;
  declare handMax: Count;
  declare deckCount: Count;
  declare deckMax: Count;
  /** my player's deck count sits under the hand: a CSS transform, or '' */
  declare deckTransform: string;
  declare manaCount: Count;
  declare manaMax: Count;
  declare manaIcons: ManaIcon[];
  /** the general's portrait-hex image URL, already scaled for the resource scale */
  declare portrait: string;
  declare hp: Count;
  /** null when it does not apply (single player, spectating, my own panel) */
  declare connection: ConnectionStatus | null;

  constructor() {
    super();
    this.username = '';
    this.showRank = true;
    this.rank = '?';
    this.handCount = 0;
    this.handMax = 0;
    this.deckCount = 0;
    this.deckMax = 0;
    this.deckTransform = '';
    this.manaCount = 0;
    this.manaMax = 0;
    this.manaIcons = [];
    this.portrait = '';
    this.hp = '';
    this.connection = null;
  }

  // light DOM (§3.1): the Bootstrap-importing SCSS keeps applying
  createRenderRoot() {
    return this;
  }

  render() {
    const connection = this.connection;
    // no whitespace between the inline-block icons, as jQuery appended them
    const icons = this.manaIcons.map((icon) => html`<div class=${manaIconClass(icon)}></div>`);
    return html`<div class="background"></div>
      <div class="user-details">
        <div class="user-name">${this.username}</div>
        ${this.showRank ? html`<div class="user-rank hide">${this.rank}</div>` : nothing}
      </div>
      <div class="hand">
        <div class="hand-icon uppercase">${i18next.t('battle.hand_indicator_label')}</div>
        <div class="hand-count">
          <span class="hand-count-current">${this.handCount}</span> /
          <span class="hand-count-max">${this.handMax}</span>
        </div>
      </div>
      <div class="deck" style=${this.deckTransform ? `transform: ${this.deckTransform};` : ''}>
        <div class="deck-icon uppercase">${i18next.t('battle.deck_indicator_label')}</div>
        <div class="deck-count">
          <span class="deck-count-current">${this.deckCount}</span> /
          <span class="deck-count-max">${this.deckMax}</span>
        </div>
      </div>
      <div class="mana">
        <!-- no whitespace between the inline-block icons, as jQuery appended them -->
        <div class="mana-icons">${icons}</div>
        <div class="mana-count">
          <span class="mana-count-current">${this.manaCount}</span> /
          <span class="mana-count-max">${this.manaMax}</span>
        </div>
      </div>
      <div class="general-portrait">
        <div
          class="general-portrait-image"
          style=${`background-image: url(${this.portrait})`}
        ></div>
        <div class="general-hp">${this.hp}</div>
      </div>
      ${
        connection == null
          ? nothing
          : html`<div
              class=${connection.connected ? 'connection-status connected' : 'connection-status'}
              data-status-msg=${connection.message}
            ></div>`
      }`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, GamePlayer);

declare global {
  interface HTMLElementTagNameMap {
    [TAG]: GamePlayer;
  }
}
