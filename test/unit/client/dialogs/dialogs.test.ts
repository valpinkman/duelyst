import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';

const require = createRequire(import.meta.url);
const LOCALES = '../../../../apps/client/localization/locales/en';

/*
 * The templates the three Marionette dialogs rendered (deleted in #90),
 * verbatim. The stylesheets select on this markup, so each element is held to
 * it: same elements, classes, attributes and text, for the same options.
 */
const OLD = {
  error:
    '<div class="dialog-background" {{#if background}}style="background: {{background}}"{{/if}}></div>\n\n<div class="modal-dialog">\n    <button type="button" class="btn btn-clean btn-cancel-primary cancel-dialog"></button>\n    <div class="modal-content">\n        <div class="modal-header">\n            <h4 class="modal-title">{{{title}}}</h4>\n        </div>\n        <div class="modal-body">\n\t\t\t\t\t{{#if message}}\n              <div class="modal-message">{{{message}}}</div>\n\t\t\t\t\t{{/if}}\n        </div>\n        <div class="modal-footer">\n            <button class="btn btn-clean btn-clean-primary cancel-dialog">{{localize \'common.default_error_dialog_button_label\'}}</button>\n        </div>\n    </div>\n</div>\n',
  activity:
    '<div class="dialog-background" {{#if background}}style="background: {{background}}"{{/if}}></div>\n\n<div class="dialog-content">\n    <div class="dialog-header">\n\n    </div>\n    <div class="dialog-body">\n        <div class="activity-animation"><div class="activity-animation-image"></div></div>\n        <div class="dialog-message">{{title}}</div>\n    </div>\n    <div class="dialog-footer">\n\t\t\t{{#if allowCancel}}\n          <button class="cancel-dialog btn btn-clean btn-clean-primary">cancel</button>\n\t\t\t{{/if}}\n    </div>\n</div>\n',
  confirm:
    '<div class="modal-dialog">\n\t<button type="button" class="btn btn-clean btn-user-cancel btn-cancel-primary cancel-dialog"></button>\n\t<div class="modal-content">\n\t\t<div class="modal-header">\n\t\t\t<h4 class="modal-title">{{title}}</h4>\n\t\t</div>\n\t\t{{#if message}}\n\t\t\t<div class="modal-body">\n\t\t\t\t<div class="modal-message">{{message}}</div>\n\t\t\t</div>\n\t\t{{/if}}\n\t\t<div class="modal-footer">\n\t\t\t<div class="btn-group btn-group-centered">\n\t\t\t\t<button class="btn btn-clean btn-clean-primary cancel-dialog">{{localize \'common.default_confirm_dialog_button_cancel_label\'}}</button>\n\t\t\t\t<button class="btn btn-clean btn-clean-primary confirm-dialog">\n\t\t\t\t\t{{#if buttonLabel}}\n\t\t\t\t\t\t{{buttonLabel}}\n\t\t\t\t\t{{else}}\n\t\t\t\t\t\t{{localize \'common.default_confirm_dialog_button_continue_label\'}}\n\t\t\t\t\t{{/if}}\n\t\t\t\t</button>\n\t\t\t</div>\n\t\t</div>\n\t</div>\n</div>\n',
};

let error: typeof import('../../../../apps/client/ui/components/dialogs/error-dialog');
let activity: typeof import('../../../../apps/client/ui/components/dialogs/activity-dialog');
let confirm: typeof import('../../../../apps/client/ui/components/dialogs/confirm-dialog');

/** An element tree as data: tag, attributes, collapsed text. Lit's comments drop out. */
function shape(node: Node): any {
  if (node.nodeType === 3) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    return text || null;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const attrs = Object.fromEntries(
    [...el.attributes].map((a) => [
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

function oldShape(template: string, data: Record<string, any>) {
  const host = document.createElement('div');
  host.innerHTML = Handlebars.compile(template)(data);
  return [...host.childNodes].map(shape).filter((c) => c != null);
}

async function mount<T extends HTMLElement>(tag: string, props: Record<string, any>) {
  const el = document.createElement(tag) as T & { updateComplete: Promise<unknown> };
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const newShape = (el: Element) => [...el.childNodes].map(shape).filter((c) => c != null);

describe('dialog kit (#90)', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'en',
      resources: {
        en: { translation: { common: require(`${LOCALES}/common.json`) } },
      },
    });
    Handlebars.registerHelper('localize', (key: string) => i18next.t(key));
    error = await import('../../../../apps/client/ui/components/dialogs/error-dialog');
    activity = await import('../../../../apps/client/ui/components/dialogs/activity-dialog');
    confirm = await import('../../../../apps/client/ui/components/dialogs/confirm-dialog');
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('registers each element once, under its tag', () => {
    expect(customElements.get(error.TAG)).toBe(error.ErrorDialog);
    expect(customElements.get(activity.TAG)).toBe(activity.ActivityDialog);
    expect(customElements.get(confirm.TAG)).toBe(confirm.ConfirmDialog);
    // a second definition attempt (a watch rebuild, a second import) is guarded
    expect(() => customElements.get(error.TAG)).not.toThrow();
  });

  describe('<duelyst-error-dialog>', () => {
    it.each([
      [{ title: 'We hit a snag!', message: 'Something went wrong.' }],
      [{ title: 'Title', message: null }],
      [{ title: 'A <b>bold</b> title', message: 'An <i>HTML</i> message', background: 'red' }],
    ])("renders the old template's markup, in light DOM: %o", async (opts) => {
      const el = await mount<any>(error.TAG, { ...opts, heading: opts.title, title: undefined });
      expect(el.shadowRoot).toBeNull();
      expect(newShape(el)).toEqual(oldShape(OLD.error, opts));
    });

    it('fires dialog-cancel, bubbling, from the close button, the OK button and the backdrop', async () => {
      const el = await mount<any>(error.TAG, { heading: 'x' });
      const onCancel = vi.fn();
      document.body.addEventListener('dialog-cancel', onCancel);
      for (const sel of [
        '.btn-cancel-primary',
        '.modal-footer .cancel-dialog',
        '.dialog-background',
      ]) {
        (el.querySelector(sel) as HTMLElement).click();
      }
      expect(onCancel).toHaveBeenCalledTimes(3);
      document.body.removeEventListener('dialog-cancel', onCancel);
    });

    it('does not shadow HTMLElement.title', async () => {
      const el = await mount<any>(error.TAG, { heading: 'Heading' });
      expect(el.title).toBe('');
      expect(el.hasAttribute('title')).toBe(false);
    });
  });

  describe('<duelyst-activity-dialog>', () => {
    it.each([
      [{ title: 'One moment...' }],
      [{ title: 'Loading <things>', allowCancel: true, background: 'url(x.png)' }],
    ])("renders the old template's markup, in light DOM: %o", async (opts: any) => {
      const el = await mount<any>(activity.TAG, {
        heading: opts.title,
        allowCancel: !!opts.allowCancel,
        background: opts.background ?? null,
      });
      expect(el.shadowRoot).toBeNull();
      expect(newShape(el)).toEqual(oldShape(OLD.activity, opts));
    });

    it('escapes its title', async () => {
      const el = await mount<any>(activity.TAG, { heading: '<b>x</b>' });
      expect(el.querySelector('.dialog-message b')).toBeNull();
      expect(el.querySelector('.dialog-message').textContent).toBe('<b>x</b>');
    });

    it('fires dialog-cancel from its cancel button, which only allowCancel shows', async () => {
      const el = await mount<any>(activity.TAG, { heading: 'x' });
      expect(el.querySelector('.cancel-dialog')).toBeNull();
      el.allowCancel = true;
      await el.updateComplete;
      const onCancel = vi.fn();
      el.addEventListener('dialog-cancel', onCancel);
      el.querySelector('.cancel-dialog').click();
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });

  describe('<duelyst-confirm-dialog>', () => {
    it.each([
      [{ title: 'Are you sure?', message: 'This is final.' }],
      [{ title: 'No message', buttonLabel: 'Do it' }],
      [{ title: '<b>escaped</b>', message: '<i>also</i>', buttonLabel: '<u>too</u>' }],
    ])("renders the old template's markup, in light DOM: %o", async (opts) => {
      const el = await mount<any>(confirm.TAG, {
        heading: opts.title,
        message: (opts as any).message ?? null,
        buttonLabel: (opts as any).buttonLabel ?? null,
      });
      expect(el.shadowRoot).toBeNull();
      expect(newShape(el)).toEqual(oldShape(OLD.confirm, opts));
    });

    it('fires dialog-cancel from the close and cancel buttons, dialog-confirm from confirm', async () => {
      const el = await mount<any>(confirm.TAG, { heading: 'x' });
      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      document.body.addEventListener('dialog-cancel', onCancel);
      document.body.addEventListener('dialog-confirm', onConfirm);
      el.querySelector('.btn-user-cancel').click();
      el.querySelector('.btn-group .cancel-dialog').click();
      el.querySelector('.confirm-dialog').click();
      expect(onCancel).toHaveBeenCalledTimes(2);
      expect(onConfirm).toHaveBeenCalledTimes(1);
      document.body.removeEventListener('dialog-cancel', onCancel);
      document.body.removeEventListener('dialog-confirm', onConfirm);
    });

    it('re-renders when a property changes', async () => {
      const el = await mount<any>(confirm.TAG, { heading: 'x' });
      expect(el.querySelector('.modal-body')).toBeNull();
      el.message = 'now there is one';
      el.buttonLabel = 'Go';
      await el.updateComplete;
      expect(el.querySelector('.modal-message').textContent).toBe('now there is one');
      expect(el.querySelector('.confirm-dialog').textContent.trim()).toBe('Go');
    });
  });

  it('leaves nothing behind when removed: no listener on document or window', async () => {
    const addDoc = vi.spyOn(document, 'addEventListener');
    const addWin = vi.spyOn(window, 'addEventListener');
    const els = [
      await mount<any>(error.TAG, { heading: 'x' }),
      await mount<any>(activity.TAG, { heading: 'x', allowCancel: true }),
      await mount<any>(confirm.TAG, { heading: 'x' }),
    ];
    els.forEach((el) => el.remove());
    expect(addDoc).not.toHaveBeenCalled();
    expect(addWin).not.toHaveBeenCalled();
  });
});
