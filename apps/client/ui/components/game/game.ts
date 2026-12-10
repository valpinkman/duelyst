/*
 * <duelyst-game>: the in-game layout (issue #103, docs/BACKBONE_REMOVAL_PLAN.md
 * §3.4) - the region skeleton game.scss positions, and what the old layout's
 * child views drew in it: the top bar, the bottom bar (end-turn button or
 * replay controls), the mulligan and waiting-for-opponent dialogs, the
 * followup prompt, the pre-game profile previews, the turn timer and the
 * spectator notice. Mounted by apps/client/ui/shells/game_shell.ts.
 *
 * Properties in, events out: the shell reads the game session, the game layer
 * and the managers and sets these; it also runs every fade, on the elements
 * this renders, as the old regions did. The element is `display: contents`
 * (styles/layouts/game.scss) and renders the markup the deleted templates did
 * (game.hbs, game_bottom_bar, game_choose_hand, game_starting_hand,
 * game_followup, game_player_profile_preview), because game.scss and the
 * shared modal styles select on it.
 *
 * `#app-game-player1-region`, `#app-game-player2-region` and
 * `#app-game-custom-overlay-region` also hold Marionette views: the shell's
 * transition regions append the player panels (#99) and the tutorial's
 * overlays beside what this renders there, and Lit never touches nodes
 * outside its own parts. A part that is its parent's last child would clear
 * to the end of that parent, so the comment after each preview closes it.
 *
 * Events (bubbling CustomEvents):
 *   game-submit-turn                    the end-turn button was clicked
 *   game-submit-turn-hover  { over }    the pointer entered / left it
 *   game-choose-hand-confirm            the mulligan dialog's confirm
 *   game-replay-pause / game-replay-play / game-replay-speed
 *   game-replay-real-time   { checked } the real-time switch changed
 */
import { LitElement, html, nothing } from 'lit';
import i18next from 'i18next';

export const TAG = 'duelyst-game';

/** The end-turn button's state (game_bottom_bar's _setSubmitTurnButtonTo*State). */
export interface TurnButton {
  label: string;
  myTurn: boolean;
  enemyTurn: boolean;
  finished: boolean;
}

/** The replay controls; `playing` is null until the shell first reads the replay engine. */
export interface ReplayControls {
  playing: boolean | null;
  /** already formatted, e.g. "1.0x" */
  speed: string;
  realTime: boolean;
}

/**
 * The bottom bar: `turn` for a player, `replay` for a replay, `none` for a
 * live spectator (the old view removed both controls then).
 */
export interface BottomBar {
  mode: 'turn' | 'replay' | 'none';
  turn: TurnButton;
  replay: ReplayControls;
  /** inline style of the control the shell positions under the hand, or '' */
  controlStyle: string;
}

/** The mulligan dialog or the waiting-for-opponent one. */
export interface HandDialog {
  /** null: no connection rows (single player, spectating); else whether the opponent is connected */
  opponentConnected: boolean | null;
  /** choose hand only: spectators get no confirm button */
  showConfirm?: boolean;
  /** choose hand only: the tutorial hides the button until the required cards are picked */
  confirmVisible?: boolean;
}

export interface Followup {
  /** 'Choose a Target' for a card followup, else empty, as the old view set it */
  description: string;
  /** the tutorial removes cancel and skip */
  showButtons: boolean;
}

export interface Ribbon {
  img: string;
  description: string;
  count: number;
}

/** A pre-game profile preview, data already resolved by the shell. */
export interface ProfilePreview {
  username: string;
  isOpponent: boolean;
  /** scaled profile icon URL */
  portrait: string;
  divisionName: string | null;
  divisionClass: string | null;
  ladderPosition: number | string | null;
  ribbons: Ribbon[];
}

export interface TurnTimer {
  active: boolean;
  opponent: boolean;
  /** the container's inline style (its transform and width under the hand), or '' */
  containerStyle: string;
  /** the bar's transform, or '' before the first tick */
  barTransform: string;
}

export interface SpectatorNotice {
  /** shown at all (jQuery show() wrote display: block and nothing hid it again) */
  shown: boolean;
  text: string;
  /** the spectator count with an eye icon, instead of the text */
  count: number | null;
}

export class Game extends LitElement {
  static properties = {
    topBar: { attribute: false },
    bottomBar: { attribute: false },
    chooseHand: { attribute: false },
    startingHand: { attribute: false },
    followup: { attribute: false },
    preview1: { attribute: false },
    preview2: { attribute: false },
    timer: { attribute: false },
    spectator: { attribute: false },
  };

  declare topBar: boolean;
  declare bottomBar: BottomBar | null;
  declare chooseHand: HandDialog | null;
  declare startingHand: HandDialog | null;
  declare followup: Followup | null;
  /** the preview in player 1's region, or null */
  declare preview1: ProfilePreview | null;
  declare preview2: ProfilePreview | null;
  declare timer: TurnTimer;
  declare spectator: SpectatorNotice;

  constructor() {
    super();
    this.topBar = false;
    this.bottomBar = null;
    this.chooseHand = null;
    this.startingHand = null;
    this.followup = null;
    this.preview1 = null;
    this.preview2 = null;
    this.timer = { active: false, opponent: false, containerStyle: '', barTransform: '' };
    this.spectator = { shown: false, text: '', count: null };
  }

  // light DOM (§3.1): the Bootstrap-importing SCSS keeps applying
  createRenderRoot() {
    return this;
  }

  /**
   * Render now rather than a microtask later: the shell creates its regions on
   * the region divs in onShow, and the tutorial shows a view in one at once.
   * Lit documents performUpdate() for this.
   */
  renderNow() {
    this.performUpdate();
  }

  #emit(name: string, detail: object = {}) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }

  /* region RENDER */

  render() {
    const timer = this.timer;
    const spectator = this.spectator;
    return html`<div id="app-game-content">
        <div id="app-game-player1-region">
          ${this.#renderPreview(this.preview1)}<!-- the shell's region appends after this -->
        </div>
        <div id="app-game-player2-region">
          ${this.#renderPreview(this.preview2)}<!-- the shell's region appends after this -->
        </div>
        <div id="app-game-left-region"></div>
        <div id="app-game-middle-region">
          ${this.chooseHand ? this.#renderChooseHand(this.chooseHand) : nothing}${
            this.startingHand ? this.#renderStartingHand(this.startingHand) : nothing
          }
        </div>
        <div id="app-game-right-region"></div>
        <div id="app-game-top-region">
          ${this.topBar ? html`<div id="app-game-topbar"></div>` : nothing}
        </div>
        <div id="app-game-center-region"></div>
        <div id="app-game-bottom-region">
          ${this.bottomBar ? this.#renderBottomBar(this.bottomBar) : nothing}
        </div>
      </div>
      <div id="app-game-overlay">
        <div id="spectator_notification" style=${spectator.shown ? 'display: block;' : ''}>
          <span class="message"
            >${
              spectator.count != null
                ? html`<i class="fa fa-eye"></i> ${spectator.count}`
                : spectator.text
            }</span
          >
        </div>
        <div
          class=${timer.active ? 'timer-container active' : 'timer-container'}
          style=${timer.containerStyle}
        >
          <div
            class=${timer.opponent ? 'timer-bar opponent' : 'timer-bar'}
            style=${timer.barTransform ? `transform: ${timer.barTransform};` : ''}
          ></div>
        </div>
        <div id="app-game-followup-region">
          ${this.followup ? this.#renderFollowup(this.followup) : nothing}
        </div>
        <div id="app-game-custom-overlay-region"></div>
      </div>`;
  }

  #renderBottomBar(bar: BottomBar) {
    let control: unknown = nothing;
    if (bar.mode === 'turn') {
      const turn = bar.turn;
      const cls = ['submit-turn'];
      if (turn.myTurn) cls.push('my-turn');
      if (turn.finished) cls.push('finished');
      if (turn.enemyTurn) cls.push('enemy-turn');
      control = html`<div
        class=${cls.join(' ')}
        style=${bar.controlStyle}
        @click=${() => this.#emit('game-submit-turn')}
        @mouseenter=${() => this.#emit('game-submit-turn-hover', { over: true })}
        @mouseleave=${() => this.#emit('game-submit-turn-hover', { over: false })}
      >
        <div class="turn-type">${turn.label}</div>
      </div>`;
    } else if (bar.mode === 'replay') {
      const replay = bar.replay;
      const cls =
        replay.playing == null
          ? 'replay-control'
          : replay.playing
            ? 'replay-control playing'
            : 'replay-control paused';
      control = html`<div class=${cls} style=${bar.controlStyle}>
        <div
          class="control-type control-type-pause"
          @click=${() => this.#emit('game-replay-pause')}
        >
          <i class="fa fa-pause"></i>
        </div>
        <div class="control-type control-type-play" @click=${() => this.#emit('game-replay-play')}>
          <i class="fa fa-play"></i>
        </div>
        <div
          class="control-type control-type-speed"
          @click=${() => this.#emit('game-replay-speed')}
        >
          <i class="fa fa-forward"></i>
        </div>
        <div class="control-info control-info-speed">
          <div class="control-value">${replay.speed}</div>
        </div>
        <div
          class="control-type control-type-real-time-mode"
          @change=${(e: Event) =>
            this.#emit('game-replay-real-time', {
              checked: (e.target as HTMLInputElement).checked,
            })}
        >
          <p>Real Time</p>
          <div class="switch">
            <input
              type="checkbox"
              id="checkbox-real-time-mode"
              value=""
              .checked=${replay.realTime}
            />
            <label><i></i></label>
          </div>
        </div>
      </div>`;
    }
    return html`<div id="app-game-bottombar">${control}</div>`;
  }

  #renderConnection(connected: boolean | null, connectingKey: string, connectedKey: string) {
    // the old views hid both rows with jQuery when the status did not apply,
    // and still marked "connecting" active under them
    const hidden = connected == null ? 'display: none;' : '';
    const isConnected = connected === true;
    return html`<div class="opponent-connection">
      <div
        class=${isConnected ? 'opponent-connecting modal-body' : 'opponent-connecting modal-body active'}
        style=${hidden}
      >
        ${i18next.t(connectingKey)} <i class="fa fa-circle"></i>
      </div>
      <div
        class=${isConnected ? 'opponent-connected modal-body active' : 'opponent-connected modal-body'}
        style=${hidden}
      >
        ${i18next.t(connectedKey)} <i class="fa fa-circle"></i>
      </div>
    </div>`;
  }

  #renderChooseHand(dialog: HandDialog) {
    let buttonStyle = '';
    if (dialog.showConfirm === false) buttonStyle = 'display: none;';
    else if (dialog.confirmVisible === false) buttonStyle = 'opacity: 0; pointer-events: none;';
    return html`<div id="app-game-choose-hand" class="modal duelyst-modal">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h4 class="header-dashed-text modal-title">
              ${i18next.t('battle.choose_starting_hand_title')}
            </h4>
            <p class="modal-subtitle">${i18next.t('battle.choose_starting_hand_instructions')}</p>
          </div>
          <div class="modal-body game-choose-hand"></div>
          <div class="modal-footer">
            <button
              class="btn btn-clean btn-clean-confirm confirm"
              style=${buttonStyle}
              @click=${() => this.#emit('game-choose-hand-confirm')}
            >
              <i class="fa fa-check"></i> ${i18next.t(
                'battle.choose_starting_hand_confirm_button_label',
              )}
            </button>
            ${this.#renderConnection(
              dialog.opponentConnected,
              'battle.opponent_connection_status_connecting',
              'battle.opponent_connection_status_connected',
            )}
          </div>
        </div>
      </div>
    </div>`;
  }

  #renderStartingHand(dialog: HandDialog) {
    return html`<div id="app-game-starting-hand" class="modal duelyst-modal">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h4 class="header-dashed-text modal-title">
              ${i18next.t('game_setup.waiting_for_opponent_msg')}
            </h4>
            <p class="modal-subtitle">${i18next.t('game_setup.opponent_choosing_hand_msg')}</p>
          </div>
          <div class="modal-body game-choose-hand"></div>
          <div class="modal-footer">
            ${this.#renderConnection(
              dialog.opponentConnected,
              'game_setup.opponent_connecting_msg',
              'game_setup.opponent_connected_msg',
            )}
          </div>
        </div>
      </div>
    </div>`;
  }

  #renderFollowup(followup: Followup) {
    return html`<div id="app-followup" class="modal duelyst-modal">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h4 class="header-dashed-text modal-title">${followup.description}</h4>
            <p class="modal-subtitle">Click a highlighted space to complete</p>
          </div>
          <div class="modal-body game-choose-hand"></div>
          <div class="modal-footer">
            <div class="btn-group">
              ${
                followup.showButtons
                  ? html`<button class="btn btn-clean btn-clean-primary btn-user-cancel">
                        <i class="fa fa-angle-double-left"></i> CANCEL
                      </button>
                      <button class="btn btn-clean btn-clean-primary btn-user-skip">
                        SKIP <i class="fa fa-angle-double-right"></i>
                      </button>`
                  : nothing
              }
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  #renderPreview(preview: ProfilePreview | null) {
    if (preview == null) return nothing;
    const cls = ['profile-summary'];
    if (preview.divisionClass) cls.push(preview.divisionClass);
    if (preview.isOpponent) cls.push('opponent');
    return html`<div class="app-game-player-profile-preview">
      <div class=${cls.join(' ')}>
        <img class="portrait" src=${preview.portrait} />
        <div class="user-details">
          <div class="username">${preview.username}</div>
          ${
            preview.divisionName
              ? html`<div class="division">
                  ${i18next.t('rank.current_division_message', {
                    division: preview.divisionName,
                  })}
                  ${
                    preview.ladderPosition
                      ? html`<span class="badge ladder-position">${preview.ladderPosition}</span>`
                      : nothing
                  }
                </div>`
              : nothing
          }
        </div>
      </div>
      <ul class="ribbons">
        ${preview.ribbons.map(
          (ribbon) =>
            html`<li>
              <img
                src=${ribbon.img}
                data-toggle="tooltip"
                data-placement="bottom"
                title=${ribbon.description}
              />
              ${ribbon.count > 1 ? html`<span class="count">${ribbon.count}</span>` : nothing}
            </li>`,
        )}
      </ul>
    </div>`;
  }

  /* endregion RENDER */
}

if (!customElements.get(TAG)) customElements.define(TAG, Game);

declare global {
  interface HTMLElementTagNameMap {
    [TAG]: Game;
  }
}
