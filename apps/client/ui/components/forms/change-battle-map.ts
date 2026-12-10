/*
 * <duelyst-change-battle-map>: the battle-map picker from deck select
 * (issue #91; was views/item/change_battle_map_dialog). Mounted by
 * shells/change_battle_map_shell.ts. The markup is
 * templates/item/change_battle_map_dialog.hbs's.
 *
 * `cosmetics` is the shell's list of battle maps (SDK data plus `_canUse` /
 * `_canPurchase`) and `selectedId` the profile's current one (none: the
 * "random" button is active). Owned maps submit (`prompt-submit` with
 * `{ cosmeticId }`, null for random); buyable ones dispatch
 * `cosmetic-purchase` with `{ cosmeticId }`.
 *
 * A second after it connects, it shows the old "used when you are player
 * one" popover to the left of the first button, as Bootstrap placed it with
 * the shell's root as its container; submitting or leaving removes it.
 */
import { html, nothing } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import i18next from 'i18next';
import { FormPrompt, standardTexts } from './form-prompt';
import { imageForScale } from './change-portrait';

export const TAG = 'duelyst-change-battle-map';

/** how long the popover waits before it shows, in ms */
export const POPOVER_DELAY = 1000;

export class ChangeBattleMap extends FormPrompt {
  static properties = {
    ...FormPrompt.properties,
    cosmetics: { attribute: false },
    selectedId: { attribute: false },
    hintShown: { state: true },
  };

  declare cosmetics: any[];
  declare selectedId: any;
  declare hintShown: boolean;

  protected formClass = 'cosmetics-list';
  #cosmeticId: any = null;
  #popoverTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.cosmetics = [];
    this.selectedId = null;
    this.hintShown = false;
  }

  connectedCallback() {
    super.connectedCallback();
    this.#popoverTimer = setTimeout(() => {
      this.#popoverTimer = null;
      this.hintShown = true;
    }, POPOVER_DELAY);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stopShowingPopover();
  }

  stopShowingPopover() {
    if (this.#popoverTimer != null) {
      clearTimeout(this.#popoverTimer);
      this.#popoverTimer = null;
    }
    this.hintShown = false;
  }

  protected get texts() {
    return standardTexts(i18next.t('game_setup.battle_map_saved_success_msg'));
  }

  protected renderTitle() {
    return i18next.t('game_setup.battle_map_select_title');
  }

  protected values() {
    return { cosmeticId: this.#cosmeticId };
  }

  updateValidState() {
    this.isValid = this.#cosmeticId != null;
  }

  protected beginSubmit() {
    this.stopShowingPopover();
    super.beginSubmit();
  }

  #pick(cosmetic: any) {
    if (cosmetic._canPurchase) {
      this.dispatchEvent(
        new CustomEvent('cosmetic-purchase', {
          bubbles: true,
          detail: { cosmeticId: cosmetic.id },
        }),
      );
    } else if (cosmetic._canUse) {
      this.#cosmeticId = cosmetic.id;
      this.submit();
    }
  }

  #random() {
    this.#cosmeticId = null;
    this.beginSubmit();
  }

  protected renderForm() {
    const none = this.selectedId == null;
    return html`<button
        class=${`cosmetic clear-selection${none ? ' active' : ''}`}
        data-cosmetic-id=""
        @click=${() => this.#random()}
      >
        <i class="fa fa-question"></i>
        <div class="label">${i18next.t('game_setup.battle_map_random')}</div>
      </button>
      ${this.cosmetics.map((cosmetic) => {
        const state = cosmetic._canPurchase ? ' purchasable' : cosmetic._canUse ? '' : ' disabled';
        const active = !none && String(cosmetic.id) === String(this.selectedId) ? ' active' : '';
        return html`<button
          class=${`cosmetic prompt-submit${state}${active}`}
          data-cosmetic-id=${cosmetic.id}
          @click=${() => this.#pick(cosmetic)}
        >
          <img src=${imageForScale(cosmetic.img)} />
          ${
            cosmetic._canPurchase
              ? html`<div class="locked-label">
                  <i class="fa fa-lock"></i> ${i18next.t('common.click_to_unlock')}
                </div>`
              : nothing
          }
        </button>`;
      })}`;
  }

  render() {
    return html`${super.render()}${
      this.hintShown
        ? html`<div class="tooltip change-battlemap-popover left in" data-popover>
            <div class="tooltip-arrow" style="top: 50%;"></div>
            <div class="tooltip-inner">
              ${unsafeHTML(`<p>${i18next.t('game_setup.battle_map_choose_tooltip')}</p>`)}
            </div>
          </div>`
        : nothing
    }`;
  }

  /**
   * Place the popover where Bootstrap's tooltip('show') did with placement
   * `left` and the shell's root as its container: vertically centred on the
   * first button, its border box ending at the button's left edge (plus its
   * own top/left margins), in its offset parent's coordinates, unrounded.
   */
  protected updated() {
    super.updated();
    const tip = this.querySelector<HTMLElement>('[data-popover]');
    const anchor = this.querySelector<HTMLElement>('.cosmetic');
    if (tip == null || anchor == null) return;
    tip.style.top = '0px';
    tip.style.left = '0px';
    tip.style.display = 'block';
    const parent = tip.offsetParent as HTMLElement | null;
    if (parent == null) return;
    const field = anchor.getBoundingClientRect();
    const box = parent.getBoundingClientRect();
    const top = field.top - box.top - parent.clientTop + field.height / 2 - tip.offsetHeight / 2;
    const left = field.left - box.left - parent.clientLeft - tip.offsetWidth;
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ChangeBattleMap);
