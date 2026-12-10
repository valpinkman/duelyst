/*
 * The form-prompt kit (issue #91, dialog kit part 2, #12 D4): the base class
 * of the Lit forms that replaced views/item/form_prompt_modal and its
 * subclasses (username, avatar, battle map, gift code, collection reset,
 * registration). Each form is its own element extending FormPrompt; the
 * Marionette side is shells/form_prompt_shell.ts and one shell per form.
 *
 * What the base owns, as the old view did:
 *   - the four panels and which one is `.active`: the form, "one moment...",
 *     success, error (`phase`);
 *   - submitting: `submit()` (the submit button, or Enter via the shell)
 *     validates first; a valid form leaves the form panel and dispatches
 *     `prompt-submit` with `{ values, done(result), fail(message) }`, an
 *     invalid one dispatches `prompt-invalid`. The shell does the request;
 *   - the success and error panels' timings (3 s; an error message over 30
 *     characters stays 10 s), then `prompt-success` `{ result }` or
 *     `prompt-error` `{ message }`, and back to the form after an error;
 *   - validation feedback: `.has-error` on a field's `.form-group` and the
 *     Bootstrap tooltip markup to its right, placed where Bootstrap's
 *     tooltip('show') placed it; typing in a flagged field clears its flag,
 *     and validation reruns 0.5 s after typing stops and on blur;
 *   - `prompt-cancel` from any `.prompt-cancel` button. `.btn-user-cancel`
 *     buttons need nothing here: the navigation manager listens for them app
 *     wide.
 *
 * A subclass renders its title and its form panel's content, names its
 * panel texts, and implements `updateValidState()` with `invalid()` /
 * `valid()`. Properties in, events out: no form imports a manager.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import i18next from 'i18next';

export type Phase = 'form' | 'submitted' | 'success' | 'error';

export interface PromptSubmitDetail {
  values: Record<string, any>;
  done(result?: any): void;
  fail(message: string): void;
}

export interface PanelTexts {
  submittedTitle: string;
  successTitle: string;
  successMessage: string;
  errorTitle: string;
}

export abstract class FormPrompt extends LitElement {
  static properties = {
    phase: { state: true },
    errorMessage: { state: true },
    /** a dialog hides its close button while a submission is under way */
    dialog: { type: Boolean },
  };

  declare phase: Phase;
  declare errorMessage: string;
  declare dialog: boolean;

  /** whether the last validation passed */
  isValid = true;

  // seconds, as the old view's prototype had them
  updateValidStateDelay = 0.5;
  successMessageDuration = 3.0;
  errorMessageDuration = 3.0;

  /** `.form-group`s flagged `.has-error`, by the field that flagged them */
  #groupErrors = new Set<string>();
  /** fields showing a tooltip, and its text */
  #tips = new Map<string, string>();
  #validateTimer: ReturnType<typeof setTimeout> | null = null;
  #phaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.phase = 'form';
    this.errorMessage = '';
    this.dialog = false;
  }

  // light DOM: the old stylesheets apply as is (§3.1)
  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#clearTimer('validate');
    this.#clearTimer('phase');
  }

  /* region SUBCLASS API */

  /** the `.modal-title` content */
  protected abstract renderTitle(): unknown;
  /** the content of `.prompt-form` */
  protected abstract renderForm(): unknown;
  /** what the three status panels say */
  protected abstract get texts(): PanelTexts;
  /** extra classes on `.prompt-form` (a list of cosmetics) */
  protected formClass = '';
  /** whether the dialog has the close button top right */
  protected hasCloseButton = true;

  /** Override: set `isValid`, flagging fields with `invalid()` / `valid()`. */
  updateValidState() {
    this.isValid = true;
  }

  /** Override: what `prompt-submit` carries. */
  protected values(): Record<string, any> {
    return {};
  }

  /** Override: after an error message has shown and the form is back. */
  protected onErrorComplete(_message: string) {}

  /** The value of the form control with class `cls`. */
  protected inputValue(cls: string): string {
    const input = this.querySelector<HTMLInputElement>(`.form-control.${cls}`);
    return input ? input.value : '';
  }

  /** Flag a field (by its form control's class) with a tooltip message. */
  protected invalid(field: string, message: string) {
    this.#groupErrors.add(field);
    this.#tips.set(field, message || 'Invalid input');
    this.requestUpdate();
  }

  /** Clear a field's flag: its group's `.has-error` and its tooltip. */
  protected valid(field: string) {
    this.#groupErrors.delete(field);
    // the group loses `.has-error` whichever of its fields flagged it
    const group = this.#groupOf(field);
    for (const other of this.#groupErrors) {
      if (group != null && this.#groupOf(other) === group) this.#groupErrors.delete(other);
    }
    this.#tips.delete(field);
    this.requestUpdate();
  }

  /** `.form-group` classes for a group holding `fields`. */
  protected group(extra: string, ...fields: string[]) {
    return classMap({
      'form-group': true,
      ...Object.fromEntries(
        extra
          .split(/\s+/)
          .filter(Boolean)
          .map((c) => [c, true]),
      ),
      'has-error': fields.some((f) => this.#groupErrors.has(f)),
    });
  }

  /** The tooltip Bootstrap put after a flagged field, or nothing. */
  protected tip(field: string) {
    const message = this.#tips.get(field);
    if (message == null) return nothing;
    return html`<div class="tooltip fade right in" role="tooltip" data-tip-for=${field}>
      <div class="tooltip-arrow" style="top: 50%;"></div>
      <div class="tooltip-inner">${message}</div>
    </div>`;
  }

  /** Bound to every form control: `@input` and `@blur`. */
  protected onControlInput = (e: Event) => {
    const field = this.#fieldOf(e.target as Element);
    // a flagged field turns valid on the next keystroke (the old `one('input')`)
    if (field != null && (this.#groupErrors.has(field) || this.#tips.has(field))) {
      this.valid(field);
    }
    this.onFieldInput(field);
    this.#clearTimer('validate');
    this.#validateTimer = setTimeout(() => {
      this.#validateTimer = null;
      this.updateValidState();
    }, this.updateValidStateDelay * 1000);
  };

  protected onControlBlur = () => {
    this.updateValidState();
  };

  /** Override: a field was typed in (mark it modified). */
  protected onFieldInput(_field: string | null) {}

  /* endregion SUBCLASS API */

  /* region SUBMITTING */

  get submitting() {
    return this.phase !== 'form';
  }

  /** The submit button, or the player's confirm: validate, then submit. */
  submit() {
    this.updateValidState();
    if (this.isValid && !this.submitting) {
      this.beginSubmit();
    } else {
      this.dispatchEvent(new CustomEvent('prompt-invalid', { bubbles: true }));
    }
  }

  /** Submit without validating (the battle map's "random"). */
  protected beginSubmit() {
    this.phase = 'submitted';
    const detail: PromptSubmitDetail = {
      values: this.values(),
      done: (result) => this.#succeed(result),
      fail: (message) => this.#fail(message),
    };
    this.dispatchEvent(new CustomEvent('prompt-submit', { bubbles: true, detail }));
  }

  #succeed(result: any) {
    if (!this.isConnected) return;
    this.phase = 'success';
    this.#clearTimer('phase');
    this.#phaseTimer = setTimeout(() => {
      this.#phaseTimer = null;
      this.dispatchEvent(new CustomEvent('prompt-success', { bubbles: true, detail: { result } }));
    }, this.successMessageDuration * 1000);
  }

  #fail(message: string) {
    if (!this.isConnected) return;
    this.errorMessage = message == null ? '' : String(message);
    this.phase = 'error';
    const duration = this.errorMessage.length > 30 ? 10.0 : this.errorMessageDuration;
    this.#clearTimer('phase');
    this.#phaseTimer = setTimeout(() => {
      this.#phaseTimer = null;
      this.phase = 'form';
      this.dispatchEvent(
        new CustomEvent('prompt-error', { bubbles: true, detail: { message: this.errorMessage } }),
      );
      this.onErrorComplete(this.errorMessage);
    }, duration * 1000);
  }

  /** Focus the first input (a dialog does on show). */
  focusFirstInput() {
    this.querySelector<HTMLInputElement>('input')?.focus();
  }

  /* endregion SUBMITTING */

  /* region RENDER */

  #clearTimer(which: 'validate' | 'phase') {
    if (which === 'validate' && this.#validateTimer != null) {
      clearTimeout(this.#validateTimer);
      this.#validateTimer = null;
    }
    if (which === 'phase' && this.#phaseTimer != null) {
      clearTimeout(this.#phaseTimer);
      this.#phaseTimer = null;
    }
  }

  #fieldOf(el: Element | null): string | null {
    if (el == null) return null;
    const cls = [...el.classList].find((c) => c !== 'form-control');
    return cls ?? null;
  }

  #groupOf(field: string) {
    return this.querySelector(`.form-control.${field}`)?.closest('.form-group') ?? null;
  }

  protected onSubmitClick = () => this.submit();
  protected onCancelClick = () =>
    this.dispatchEvent(new CustomEvent('prompt-cancel', { bubbles: true }));

  render() {
    const texts = this.texts;
    const active = (phase: Phase) => (this.phase === phase ? ' active' : '');
    const hideClose = this.dialog && this.submitting;
    return html`<div class="modal-dialog">
      ${
        this.hasCloseButton
          ? html`<button
              type="button"
              class="btn btn-clean btn-user-cancel btn-cancel-primary"
              style=${hideClose ? 'display: none;' : nothing}
            ></button>`
          : nothing
      }
      <div class="modal-content">
        <div class="modal-header">
          <h4 class="header-dashed-text modal-title">${this.renderTitle()}</h4>
        </div>
        <div class="modal-body">
          <div class=${`prompt-form${this.formClass ? ` ${this.formClass}` : ''}${active('form')}`}>
            ${this.renderForm()}
          </div>

          <div class=${`prompt-submitted${active('submitted')}`}>
            <div class="activity-animation"><div class="activity-animation-image"></div></div>
            <h2 class="prompt-title">${texts.submittedTitle}</h2>
          </div>

          <div class=${`prompt-success${active('success')}`}>
            <div class="icon-container"><i class="fa fa-check"></i></div>
            <h2 class="prompt-title">${texts.successTitle}</h2>
            <p class="prompt-message">${texts.successMessage}</p>
          </div>

          <div class=${`prompt-error${active('error')}`}>
            <div class="icon-container"><i class="fa fa-times"></i></div>
            <h2 class="prompt-title">${texts.errorTitle}</h2>
            <p class="prompt-message error-message">${this.errorMessage}</p>
          </div>
        </div>
      </div>
    </div>`;
  }

  /**
   * Place each tooltip where Bootstrap 3's tooltip('show') did with placement
   * `right`: vertically centred on its field, its border box starting at the
   * field's right edge plus its own left margin, in the coordinates of its
   * offset parent (the `.form-group`, which is `position: relative`). Like
   * Bootstrap's last `$tip.offset()`, the values are not rounded, and the
   * height is the tip's integer offsetHeight.
   */
  protected updated() {
    for (const tip of this.querySelectorAll<HTMLElement>('.tooltip[data-tip-for]')) {
      tip.style.top = '0px';
      tip.style.left = '0px';
      tip.style.display = 'block';
      const input = tip.previousElementSibling as HTMLElement | null;
      const parent = tip.offsetParent as HTMLElement | null;
      if (input == null || parent == null) continue;
      const field = input.getBoundingClientRect();
      const box = parent.getBoundingClientRect();
      const top = field.top - box.top - parent.clientTop + field.height / 2 - tip.offsetHeight / 2;
      const left = field.right - box.left - parent.clientLeft;
      tip.style.top = `${top}px`;
      tip.style.left = `${left}px`;
    }
  }

  /* endregion RENDER */
}

/** The panel texts most forms share. */
export function standardTexts(successMessage: string): PanelTexts {
  return {
    submittedTitle: i18next.t('common.loading_dialog_one_moment_label'),
    successTitle: i18next.t('common.success_title'),
    successMessage,
    errorTitle: i18next.t('common.error_occurred_title'),
  };
}

export type { TemplateResult };
