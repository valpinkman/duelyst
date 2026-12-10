import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import Handlebars from 'handlebars';
import { OLD } from '../../fixtures/forms-old-templates';

const require = createRequire(import.meta.url);
const LOCALES = '../../../../apps/client/localization/locales/en';
const FORMS = '../../../../apps/client/ui/components/forms';

let username: typeof import('../../../../apps/client/ui/components/forms/change-username');
let select: typeof import('../../../../apps/client/ui/components/forms/select-username');
let portrait: typeof import('../../../../apps/client/ui/components/forms/change-portrait');
let battleMap: typeof import('../../../../apps/client/ui/components/forms/change-battle-map');
let giftCode: typeof import('../../../../apps/client/ui/components/forms/redeem-gift-code');
let reset: typeof import('../../../../apps/client/ui/components/forms/account-inventory-reset');
let registration: typeof import('../../../../apps/client/ui/components/forms/registration');

/** An element tree as data: tag, attributes, collapsed text. Comments drop out. */
function shape(node: Node): any {
  if (node.nodeType === 3) {
    const text = node.textContent!.replace(/\s+/g, ' ').trim();
    return text || null;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const attrs = Object.fromEntries(
    [...el.attributes]
      .filter((a) => a.name !== 'data-tip-for' && a.name !== 'data-popover')
      .map((a) => [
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

/** The old template rendered, with what the old onRender did after it. */
function oldShape(name: string, data: Record<string, any>, after?: (root: Element) => void) {
  const host = document.createElement('div');
  host.innerHTML = Handlebars.compile(OLD[name])(data);
  host.querySelector('.prompt-form')!.classList.add('active');
  after?.(host);
  return [...host.childNodes].map(shape).filter((c) => c != null);
}

const newShape = (el: Element) => [...el.childNodes].map(shape).filter((c) => c != null);

async function mount<T = any>(tag: string, props: Record<string, any> = {}): Promise<T> {
  const el: any = document.createElement(tag);
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

async function type(el: any, cls: string, value: string) {
  const input = el.querySelector(`.form-control.${cls}`) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  return input;
}

async function blur(el: any, cls: string) {
  el.querySelector(`.form-control.${cls}`).dispatchEvent(new Event('blur'));
  await el.updateComplete;
}

const panel = (el: Element) =>
  ['prompt-form', 'prompt-submitted', 'prompt-success', 'prompt-error'].filter((c) =>
    el.querySelector(`.${c}`)!.classList.contains('active'),
  );

const COSMETICS = [
  { id: 2, img: 'resources/a.png', _canUse: false, _canPurchase: true },
  { id: 3, img: 'resources/b.png', _canUse: false, _canPurchase: false },
  { id: 1, img: 'resources/c.png', _canUse: true, _canPurchase: false },
];

describe('form-prompt kit (#91)', () => {
  beforeAll(async () => {
    const ns = [
      'common',
      'profile',
      'login',
      'game_setup',
      'gift_code_modal',
      'registration',
    ] as const;
    await i18next.init({
      lng: 'en',
      resources: {
        en: {
          translation: Object.fromEntries(ns.map((n) => [n, require(`${LOCALES}/${n}.json`)])),
        },
      },
    });
    const CONFIG = require('@duelyst/common/config');
    const RSX = require('@duelyst/data/resources');
    Handlebars.registerHelper('localize', (opts: any) =>
      opts.hash ? i18next.t(opts.hash.key, opts.hash) : i18next.t(opts),
    );
    Handlebars.registerHelper('imageForResourceScale', (path: any) =>
      typeof path === 'string' ? RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS) : '',
    );
    username = await import(`${FORMS}/change-username`);
    select = await import(`${FORMS}/select-username`);
    portrait = await import(`${FORMS}/change-portrait`);
    battleMap = await import(`${FORMS}/change-battle-map`);
    giftCode = await import(`${FORMS}/redeem-gift-code`);
    reset = await import(`${FORMS}/account-inventory-reset`);
    registration = await import(`${FORMS}/registration`);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers each form once, under its tag, in light DOM', async () => {
    for (const m of [username, select, portrait, battleMap, giftCode, reset, registration]) {
      const [cls] = Object.values(m).filter((v) => typeof v === 'function' && 'properties' in v);
      expect(customElements.get(m.TAG)).toBe(cls);
      const el = await mount(m.TAG);
      expect(el.shadowRoot).toBeNull();
    }
  });

  describe("renders each deleted template's markup", () => {
    it('change username: free, paid, and already changed this month', async () => {
      const day = 24 * 3600 * 1000;
      const cases = [
        [null, { canChangeUsernameThisMonth: true, canChangeUsernameForFree: true }],
        [
          Date.now() - 40 * day,
          { canChangeUsernameThisMonth: true, canChangeUsernameForFree: false },
        ],
        [Date.now() - day, { canChangeUsernameThisMonth: false, canChangeUsernameForFree: false }],
      ] as const;
      for (const [usernameUpdatedAt, helpers] of cases) {
        const el = await mount(username.TAG, { usernameUpdatedAt });
        expect(newShape(el)).toEqual(oldShape('change_username', helpers));
        el.remove();
      }
    });

    it('select username', async () => {
      expect(newShape(await mount(select.TAG))).toEqual(oldShape('select_username', {}));
    });

    it('change avatar, with a sale badge on a purchasable one', async () => {
      const cosmetics = [
        { ...COSMETICS[0], sale_id: 's1', sale_price: '50', sale_discount_percent: 25 },
        COSMETICS[1],
        COSMETICS[2],
      ];
      const el = await mount(portrait.TAG, { cosmetics });
      expect(newShape(el)).toEqual(oldShape('change_portrait', { _cosmetics: cosmetics }));
    });

    it('battle map, with the selected map or "random" active', async () => {
      for (const selectedId of [null, 1]) {
        const el = await mount(battleMap.TAG, { cosmetics: COSMETICS, selectedId });
        el.stopShowingPopover();
        await el.updateComplete;
        expect(newShape(el)).toEqual(
          oldShape('change_battle_map_dialog', { _cosmetics: COSMETICS }, (root) => {
            const sel =
              selectedId == null
                ? '.clear-selection'
                : `.cosmetic[data-cosmetic-id='${selectedId}']`;
            root.querySelector(sel)!.classList.add('active');
          }),
        );
        el.remove();
      }
    });

    it('gift code, collection reset', async () => {
      expect(newShape(await mount(giftCode.TAG))).toEqual(oldShape('redeem_gift_code_modal', {}));
      expect(newShape(await mount(reset.TAG))).toEqual(
        oldShape('account_inventory_reset_modal', {}),
      );
    });

    it('registration, with and without invite codes and reCAPTCHA', async () => {
      for (const [inviteCodesActive, recaptchaActive] of [
        [false, false],
        [true, true],
      ]) {
        const el = await mount(registration.TAG, { inviteCodesActive, recaptchaActive });
        expect(newShape(el)).toEqual(
          oldShape('registration', {
            areInviteCodesActive: inviteCodesActive,
            isRecaptchaActive: recaptchaActive,
          }),
        );
        el.remove();
      }
    });
  });

  describe('validation', () => {
    it('flags an invalid field with .has-error and a right-hand tooltip after the field', async () => {
      const el = await mount(giftCode.TAG);
      const input = await type(el, 'gift-code', 'ab');
      await blur(el, 'gift-code');
      const group = input.closest('.form-group')!;
      expect(group.classList.contains('has-error')).toBe(true);
      const tip = input.nextElementSibling as HTMLElement;
      expect(tip.className).toBe('tooltip fade right in');
      expect(tip.getAttribute('role')).toBe('tooltip');
      expect(tip.querySelector('.tooltip-inner')!.textContent).toBe(
        i18next.t('redeem_gift_code_modal.min_char_requirement_error'),
      );
      expect(tip.style.display).toBe('block');
      expect(el.isValid).toBe(false);
    });

    it('clears the flag on the next keystroke, and revalidates 0.5 s after typing stops', async () => {
      vi.useFakeTimers();
      const el = await mount(giftCode.TAG);
      await type(el, 'gift-code', 'ab');
      await blur(el, 'gift-code');
      expect(el.querySelector('.has-error')).not.toBeNull();

      await type(el, 'gift-code', 'abc');
      expect(el.querySelector('.has-error')).toBeNull();
      expect(el.querySelector('.tooltip')).toBeNull();
      expect(el.isValid).toBe(false);
      vi.advanceTimersByTime(500);
      await el.updateComplete;
      expect(el.isValid).toBe(true);
    });

    it('change username: alphanumeric 3-18 and different from the current name', async () => {
      const el = await mount(username.TAG, { currentUsername: 'same' });
      await type(el, 'username', 'a!');
      await blur(el, 'username');
      expect(el.querySelector('.tooltip-inner').textContent).toBe(
        '3 to 18 alphanumeric characters',
      );
      await type(el, 'username', 'same');
      await blur(el, 'username');
      expect(el.querySelector('.tooltip-inner').textContent).toBe('Username must be different');
      await type(el, 'username', 'fresh');
      await blur(el, 'username');
      expect(el.querySelector('.tooltip')).toBeNull();
      expect(el.isValid).toBe(true);
    });

    it('registration: password rules, a group losing .has-error as a whole, and the name check', async () => {
      const checkUsername = vi.fn(async () => false);
      const el = await mount(registration.TAG, { checkUsername });
      await type(el, 'password', 'short');
      await blur(el, 'password');
      const group = el.querySelector('.form-control.password').closest('.form-group');
      expect(group.classList.contains('has-error')).toBe(true);
      await type(el, 'password', 'longenough');
      await type(el, 'password-confirm', 'different!');
      await blur(el, 'password-confirm');
      expect(el.querySelector('.password-confirm + .tooltip .tooltip-inner').textContent).toBe(
        i18next.t('registration.registration_validation_passwords_dont_match'),
      );
      await type(el, 'password-confirm', 'longenough');
      await blur(el, 'password-confirm');
      expect(group.classList.contains('has-error')).toBe(false);

      await type(el, 'username', 'taken');
      await blur(el, 'username');
      expect(checkUsername).toHaveBeenCalledWith('taken');
      await Promise.resolve();
      await el.updateComplete;
      expect(el.querySelector('.username + .tooltip .tooltip-inner').textContent).toBe(
        i18next.t('registration.registration_validation_username_exists'),
      );
      // a taken name does not block submitting
      expect(el.isValid).toBe(true);
    });

    it('registration: the referral button swaps in the referral field', async () => {
      const el = await mount(registration.TAG);
      el.querySelector('#show_friend_referral_code_button').click();
      await el.updateComplete;
      expect(el.querySelector('#formGroupFriendReferralButton').classList.contains('hide')).toBe(
        true,
      );
      expect(el.querySelector('#formGroupFriendReferralInput').classList.contains('hide')).toBe(
        false,
      );
    });
  });

  describe('submitting', () => {
    it('invalid: prompt-invalid and stays on the form', async () => {
      const el = await mount(giftCode.TAG);
      const invalid = vi.fn();
      const submit = vi.fn();
      el.addEventListener('prompt-invalid', invalid);
      el.addEventListener('prompt-submit', submit);
      el.querySelector('.prompt-submit').click();
      expect(invalid).toHaveBeenCalledTimes(1);
      expect(submit).not.toHaveBeenCalled();
      expect(panel(el)).toEqual(['prompt-form']);
    });

    it('success: one moment, then success for 3 s, then prompt-success with the result', async () => {
      vi.useFakeTimers();
      const el = await mount(giftCode.TAG);
      await type(el, 'gift-code', 'GIFT-123');
      let detail: any;
      el.addEventListener('prompt-submit', (e: any) => (detail = e.detail));
      const success = vi.fn();
      el.addEventListener('prompt-success', success);

      el.querySelector('.prompt-submit').click();
      await el.updateComplete;
      expect(detail.values).toEqual({ giftCode: 'GIFT-123' });
      expect(panel(el)).toEqual(['prompt-submitted']);
      // a second submit while one is under way does nothing
      el.submit();
      expect(el.submitting).toBe(true);

      detail.done({ ok: 1 });
      await el.updateComplete;
      expect(panel(el)).toEqual(['prompt-success']);
      vi.advanceTimersByTime(2999);
      expect(success).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(success.mock.calls[0][0].detail).toEqual({ result: { ok: 1 } });
    });

    it('error: the message for 3 s (10 s past 30 characters), then back to the form', async () => {
      vi.useFakeTimers();
      for (const [message, ms] of [
        ['Nope', 3000],
        ['This message is longer than thirty characters', 10000],
      ] as const) {
        const el = await mount(giftCode.TAG);
        await type(el, 'gift-code', 'GIFT-123');
        let detail: any;
        el.addEventListener('prompt-submit', (e: any) => (detail = e.detail));
        const error = vi.fn();
        el.addEventListener('prompt-error', error);
        el.submit();
        detail.fail(message);
        await el.updateComplete;
        expect(panel(el)).toEqual(['prompt-error']);
        expect(el.querySelector('.error-message').textContent).toBe(message);
        vi.advanceTimersByTime(ms - 1);
        expect(error).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        await el.updateComplete;
        expect(error.mock.calls[0][0].detail).toEqual({ message });
        expect(panel(el)).toEqual(['prompt-form']);
        // the gift code then flags its field with the server's message
        expect(el.querySelector('.gift-code + .tooltip .tooltip-inner').textContent).toBe(message);
        el.remove();
      }
    });

    it('a dialog hides its close button while submitting and shows it again after an error', async () => {
      vi.useFakeTimers();
      const el = await mount(username.TAG, { dialog: true, currentUsername: 'old' });
      await type(el, 'username', 'newname');
      let detail: any;
      el.addEventListener('prompt-submit', (e: any) => (detail = e.detail));
      el.submit();
      await el.updateComplete;
      const close = el.querySelector('.btn-cancel-primary') as HTMLElement;
      expect(close.style.display).toBe('none');
      detail.fail('x');
      vi.advanceTimersByTime(3000);
      await el.updateComplete;
      expect(close.style.display).toBe('');
    });

    it('prompt-cancel from the "OK" of a username already changed this month', async () => {
      const el = await mount(username.TAG, { usernameUpdatedAt: Date.now() });
      const cancel = vi.fn();
      el.addEventListener('prompt-cancel', cancel);
      el.querySelector('.prompt-cancel').click();
      expect(cancel).toHaveBeenCalledTimes(1);
    });
  });

  describe('cosmetics', () => {
    it('avatar: an owned icon submits it, a buyable one asks to buy, a locked one does nothing', async () => {
      const cosmetics = [
        { ...COSMETICS[0], sale_id: 's1', sale_price: '50' },
        COSMETICS[1],
        COSMETICS[2],
      ];
      const el = await mount(portrait.TAG, { cosmetics });
      const submit = vi.fn();
      const purchase = vi.fn();
      el.addEventListener('prompt-submit', (e: any) => submit(e.detail.values));
      el.addEventListener('cosmetic-purchase', (e: any) => purchase(e.detail));
      const buttons = el.querySelectorAll('.portrait');
      buttons[1].click();
      expect(submit).not.toHaveBeenCalled();
      buttons[0].click();
      expect(purchase).toHaveBeenCalledWith({
        cosmeticId: 2,
        saleData: { saleId: 's1', salePrice: 50 },
      });
      buttons[2].click();
      expect(submit).toHaveBeenCalledWith({ cosmeticId: 1 });
    });

    it('battle map: "random" submits null without validating; the popover shows after 1 s and goes on submit', async () => {
      vi.useFakeTimers();
      const el = await mount(battleMap.TAG, { cosmetics: COSMETICS });
      expect(el.querySelector('.change-battlemap-popover')).toBeNull();
      vi.advanceTimersByTime(battleMap.POPOVER_DELAY);
      await el.updateComplete;
      const pop = el.querySelector('.change-battlemap-popover');
      expect(pop.className).toBe('tooltip change-battlemap-popover left in');
      expect(pop.querySelector('.tooltip-inner p').textContent).toBe(
        'The Battle Map you choose will be used when you are player one.',
      );
      const submit = vi.fn();
      el.addEventListener('prompt-submit', (e: any) => submit(e.detail.values));
      el.querySelector('.clear-selection').click();
      await el.updateComplete;
      expect(submit).toHaveBeenCalledWith({ cosmeticId: null });
      expect(el.querySelector('.change-battlemap-popover')).toBeNull();
    });

    it('battle map: the popover lands where jQuery put it, 5rem right of its target because of the slide-in', async () => {
      // happy-dom does no layout: give the first button and the popover the
      // boxes a browser would, with the popover drawn at translateX(-50px)
      // (its animation's first frame) while it sits at left 0.
      vi.useFakeTimers();
      const rect = (left: number, top: number, width: number, height: number) =>
        ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
      const proto = HTMLElement.prototype;
      const fakes: Record<string, unknown> = {
        offsetParent: document.body,
        offsetWidth: 215,
        offsetHeight: 60,
      };
      const saved = Object.keys(fakes).map(
        (key) => [key, Object.getOwnPropertyDescriptor(proto, key)] as const,
      );
      for (const [key, value] of Object.entries(fakes)) {
        Object.defineProperty(proto, key, { configurable: true, get: () => value });
      }
      const spies = [
        vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
          if (this.matches('[data-popover]')) return rect(100 - 50, 40, 215, 60);
          return rect(500, 300, 120, 100);
        }),
      ];
      try {
        const el = await mount(battleMap.TAG, { cosmetics: COSMETICS });
        vi.advanceTimersByTime(battleMap.POPOVER_DELAY);
        await el.updateComplete;
        const pop = el.querySelector('[data-popover]') as HTMLElement;
        // target: left 500 - 215 = 285, top 300 + 50 - 30 = 320; jQuery moves
        // the drawn box (50, 40) there: css left 235, top 280
        expect(pop.style.left).toBe('235px');
        expect(pop.style.top).toBe('280px');
      } finally {
        for (const s of spies) s.mockRestore();
        for (const [key, descriptor] of saved) {
          if (descriptor) Object.defineProperty(proto, key, descriptor);
          else delete (proto as any)[key];
        }
      }
    });
  });

  it('leaves no timer behind when removed mid-way', async () => {
    vi.useFakeTimers();
    const el = await mount(battleMap.TAG, { cosmetics: COSMETICS });
    const success = vi.fn();
    el.addEventListener('prompt-success', success);
    let detail: any;
    el.addEventListener('prompt-submit', (e: any) => (detail = e.detail));
    el.querySelector('.cosmetic.prompt-submit:last-child').click();
    detail.done();
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(success).not.toHaveBeenCalled();
  });
});
