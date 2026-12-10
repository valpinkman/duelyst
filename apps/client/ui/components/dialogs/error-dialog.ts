/*
 * <duelyst-error-dialog>: the shared error dialog (issue #90, dialog kit part
 * 1, #12 D4). Mounted by apps/client/ui/shells/error_dialog_shell.ts, which
 * the navigation manager shows in its overlay region.
 *
 * Properties in, events out: the shell sets the heading, message and optional
 * background, and turns `dialog-cancel` (the close button, the OK button or a
 * click on the background) into the sound, the dialog's destruction and its
 * Backbone `cancel` event.
 *
 * The markup is what templates/item/error_dialog.hbs rendered, because
 * styles/item/dialogs.scss and modals.scss select on it. The element is
 * `display: contents`: the shell's root (`#app-error-dialog.dialog
 * .prompt-modal`) is the flex container that centres `.modal-dialog`.
 *
 * Heading and message are HTML, as the template's triple-stash made them:
 * callers pass locale strings and server error messages with markup in them.
 */
import { LitElement, html, nothing } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { styleMap } from 'lit/directives/style-map.js';
import i18next from 'i18next';

export const TAG = 'duelyst-error-dialog';

export class ErrorDialog extends LitElement {
  static properties = {
    heading: { type: String },
    message: { type: String },
    background: { type: String },
  };

  /** `title` would shadow HTMLElement's own */
  declare heading: string;
  declare message: string | null;
  /** a CSS `background` for the backdrop */
  declare background: string | null;

  constructor() {
    super();
    this.heading = '';
    this.message = null;
    this.background = null;
  }

  // light DOM: the old stylesheets apply as is (§3.1)
  createRenderRoot() {
    return this;
  }

  #cancel() {
    this.dispatchEvent(new CustomEvent('dialog-cancel', { bubbles: true }));
  }

  render() {
    const cancel = () => this.#cancel();
    return html`<div
        class="dialog-background"
        style=${this.background ? styleMap({ background: this.background }) : nothing}
        @click=${cancel}
      ></div>
      <div class="modal-dialog">
        <button
          type="button"
          class="btn btn-clean btn-cancel-primary cancel-dialog"
          @click=${cancel}
        ></button>
        <div class="modal-content">
          <div class="modal-header">
            <h4 class="modal-title">${unsafeHTML(this.heading ?? '')}</h4>
          </div>
          <div class="modal-body">
            ${
              this.message
                ? html`<div class="modal-message">${unsafeHTML(String(this.message))}</div>`
                : nothing
            }
          </div>
          <div class="modal-footer">
            <button class="btn btn-clean btn-clean-primary cancel-dialog" @click=${cancel}>
              ${i18next.t('common.default_error_dialog_button_label')}
            </button>
          </div>
        </div>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ErrorDialog);
