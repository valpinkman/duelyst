/*
 * <duelyst-confirm-dialog>: the shared "are you sure?" dialog (issue #90,
 * dialog kit part 1, #12 D4). Mounted by
 * apps/client/ui/shells/confirm_dialog_shell.ts, which the navigation manager
 * shows in its overlay region.
 *
 * Properties in, events out: the shell sets the heading, message and button
 * label, and turns `dialog-cancel` (the close and cancel buttons) and
 * `dialog-confirm` (the confirm button) into the sounds, its Backbone
 * `cancel` / `confirm` events and the dialog's destruction. A click on the
 * shell's own root, outside the dialog, is the shell's to handle: the element
 * renders no box of its own.
 *
 * The markup is what templates/item/confirm_dialog.hbs rendered, because
 * styles/item/modals.scss selects on it. The element is `display: contents` (dialogs.scss):
 * the shell's root (`#app-confirm-dialog.modal.prompt-modal`) is the flex
 * container that centres `.modal-dialog`. Heading, message and label are text.
 */
import { LitElement, html, nothing } from 'lit';
import i18next from 'i18next';

export const TAG = 'duelyst-confirm-dialog';

export class ConfirmDialog extends LitElement {
  static properties = {
    heading: { type: String },
    message: { type: String },
    buttonLabel: { type: String },
  };

  /** `title` would shadow HTMLElement's own */
  declare heading: string;
  declare message: string | null;
  /** the confirm button's label; the localized "OK" when unset */
  declare buttonLabel: string | null;

  constructor() {
    super();
    this.heading = '';
    this.message = null;
    this.buttonLabel = null;
  }

  // light DOM: the old stylesheets apply as is (§3.1)
  createRenderRoot() {
    return this;
  }

  #emit(type: 'dialog-cancel' | 'dialog-confirm') {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true }));
  }

  render() {
    const cancel = () => this.#emit('dialog-cancel');
    return html`<div class="modal-dialog">
      <button
        type="button"
        class="btn btn-clean btn-user-cancel btn-cancel-primary cancel-dialog"
        @click=${cancel}
      ></button>
      <div class="modal-content">
        <div class="modal-header">
          <h4 class="modal-title">${this.heading}</h4>
        </div>
        ${
          this.message
            ? html`<div class="modal-body">
                <div class="modal-message">${this.message}</div>
              </div>`
            : nothing
        }
        <div class="modal-footer">
          <div class="btn-group btn-group-centered">
            <button class="btn btn-clean btn-clean-primary cancel-dialog" @click=${cancel}>
              ${i18next.t('common.default_confirm_dialog_button_cancel_label')}
            </button>
            <button
              class="btn btn-clean btn-clean-primary confirm-dialog"
              @click=${() => this.#emit('dialog-confirm')}
            >
              ${
                this.buttonLabel || i18next.t('common.default_confirm_dialog_button_continue_label')
              }
            </button>
          </div>
        </div>
      </div>
    </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ConfirmDialog);
