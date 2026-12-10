/*
 * <duelyst-activity-dialog>: the shared "one moment..." dialog (issue #90,
 * dialog kit part 1, #12 D4). Mounted by
 * apps/client/ui/shells/activity_dialog_shell.ts, which the navigation
 * manager shows in its overlay region.
 *
 * Properties in, events out: the shell sets the heading, whether it can be
 * cancelled and an optional background, and turns `dialog-cancel` (the
 * cancel button) into the sound, its Backbone `cancel` event and the dialog's
 * destruction.
 *
 * The markup is what templates/item/activity_dialog.hbs rendered, because
 * styles/item/dialogs.scss selects on it. The element is `display: contents` (dialogs.scss):
 * the shell's root (`#app-activity-dialog.dialog`) is the flex container that
 * centres `.dialog-content`.
 */
import { LitElement, html, nothing } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';

export const TAG = 'duelyst-activity-dialog';

export class ActivityDialog extends LitElement {
  static properties = {
    heading: { type: String },
    allowCancel: { type: Boolean },
    background: { type: String },
  };

  /** `title` would shadow HTMLElement's own */
  declare heading: string;
  declare allowCancel: boolean;
  /** a CSS `background` for the backdrop */
  declare background: string | null;

  constructor() {
    super();
    this.heading = '';
    this.allowCancel = false;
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
    return html`<div
        class="dialog-background"
        style=${this.background ? styleMap({ background: this.background }) : nothing}
      ></div>
      <div class="dialog-content">
        <div class="dialog-header"></div>
        <div class="dialog-body">
          <div class="activity-animation"><div class="activity-animation-image"></div></div>
          <div class="dialog-message">${this.heading}</div>
        </div>
        <div class="dialog-footer">
          ${
            this.allowCancel
              ? html`<button
                  class="cancel-dialog btn btn-clean btn-clean-primary"
                  @click=${() => this.#cancel()}
                >
                  cancel
                </button>`
              : nothing
          }
        </div>
      </div>`;
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, ActivityDialog);
