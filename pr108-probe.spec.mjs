// PR #108 hand check (issue #107, shop screen on Lit). Not part of the suite.
// Dev stack (duelyst-ci) only; the account is the throwaway one run.mjs registered.
import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { waitForClientBoot } from './helpers/session.mjs';

const OUT = process.env.HAND_OUT;
const USER = process.env.HAND_USER;
const results = [];
let step = 'boot';
function check(item, ok, details) {
  results.push({ item, ok: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${item} :: ${JSON.stringify(details ?? null)}`);
}

const inApp = (page, fn, arg) =>
  page.evaluate(([src, a]) => new Function(`return (${src})`)()(window.__duelystE2E, a), [
    fn.toString(),
    arg,
  ]);

async function login(page) {
  const form = page.locator('#app-login');
  await form.locator('.login-username').fill(USER);
  await form.locator('.login-password').fill('e2e-duelyst-pw');
  await form.locator('button.login').click();
  await page.waitForFunction(() => window.__duelystE2E.App.getIsLoggedIn(), null, {
    timeout: 120_000,
  });
  await page.evaluate(() => window.__duelystE2E.App.managersReadyDeferred.promise);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const deadline = Date.now() + 120_000;
  let nudgeAt = Date.now() + 10_000;
  while (!(await play.isVisible().catch(() => false))) {
    if (Date.now() > deadline) throw new Error('never reached the main menu');
    const gotIt = page.getByRole('button', { name: /got it|^ok$/i }).locator('visible=true');
    if (await gotIt.count()) await gotIt.first().click().catch(() => {});
    else if (Date.now() > nudgeAt && (await form.isVisible().catch(() => false))) {
      await inApp(page, (s) => (s.App._mainPromise == null ? s.App.main() : null));
      nudgeAt = Date.now() + 10_000;
    }
    await page.waitForTimeout(1_000);
  }
}

test('pr108 hand check', async ({ page }) => {
  test.setTimeout(900_000);
  fs.mkdirSync(OUT, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR [${step}] ${String(e)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/GPU stall|404 \(Not Found\)/.test(t)) return;
    errors.push(`CONSOLE [${step}] ${t.slice(0, 300)}`);
  });

  // in-game master volume 0 from the moment CONFIG exists (browser is --mute-audio too)
  await page.addInitScript(() => {
    let config;
    Object.defineProperty(window, 'CONFIG', {
      configurable: true,
      get: () => config,
      set: (value) => {
        config = value;
        if (value && typeof value === 'object') value.DEFAULT_MASTER_VOLUME = 0;
      },
    });
  });
  await page.goto('/');
  await waitForClientBoot(page);
  await login(page);
  await page.waitForTimeout(2000);

  const L = '.shop-layout';
  const mainMenu = async () => {
    await inApp(page, () => window.NavigationManager.getInstance().destroyModalView());
    await inApp(page, (s) => s.App._showMainMenu());
    await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
  };
  const wallet = () =>
    page.evaluate(() => {
      const im = window.InventoryManager.getInstance();
      return { gold: im.walletModel.get('gold_amount'), orbs: im.boosterPacksCollection.length };
    });
  const sidebar = () =>
    page.evaluate((l) => {
      const q = (s) => document.querySelector(`${l} ${s}`)?.textContent.trim();
      return { gold: q('.gold-amount'), orbs: q('.spirit-orb-count'), premium: q('.premium-amount') };
    }, L);
  const listState = () =>
    page.evaluate((l) => {
      const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
      const items = [...document.querySelectorAll(`${l} .product-list .shop-product-item`)].filter(vis);
      return {
        activeCategory: [...document.querySelectorAll(`${l} .shop-menu button.active`)].map((b) => b.dataset.value),
        subTabs: [...document.querySelectorAll(`${l} .sub-category-menu li`)].filter(vis).map((li) => li.textContent.trim()),
        activeSub: [...document.querySelectorAll(`${l} .sub-category-menu li.active`)].map((li) => li.textContent.trim()),
        items: items.length,
        purchased: items.filter((i) => i.classList.contains('purchased')).length,
      };
    }, L);
  const hint = (tab) =>
    page.evaluate(
      ([l, name]) => {
        const tip = document.querySelector(`${l} .spirit-orb-product-popover`);
        const li = document.querySelector(`${l} .shop-spirit-orbs.${name} li`);
        if (!tip || !li) return { tip: !!tip, li: !!li };
        const a = tip.getBoundingClientRect();
        const b = li.getBoundingClientRect();
        return {
          tip: true,
          count: document.querySelectorAll(`${l} .spirit-orb-product-popover`).length,
          leftOfFirst: a.left + a.width / 2 < b.left + b.width / 2,
          vOverlap: a.bottom > b.top && a.top < b.bottom,
          tipX: [a.left, a.right].map(Math.round),
          text: tip.innerText.trim().slice(0, 80),
        };
      },
      [L, tab],
    );
  const orbTabs = () =>
    page.evaluate((l) => {
      const lis = [...document.querySelectorAll(`${l} .shop-spirit-orbs-container .sub-category-menu li`)];
      return {
        tabs: lis.map((li) => li.className.split(' ')[0]),
        active: lis.filter((li) => li.classList.contains('active')).map((li) => li.className.split(' ')[0]),
      };
    }, L);
  const pickCategory = async (cat) => {
    await page.locator(`${L} .shop-menu button[data-value='${cat}']`).click();
    if (cat !== 'spirit-orbs') await page.waitForSelector(`${L} .product-list .shop-product-item`);
    else await page.waitForSelector(`${L} .shop-spirit-orbs-container`);
    await page.waitForTimeout(500);
  };

  const backInfo = () => page.evaluate((l) => ({
    shop: !!document.querySelector(l), btns: [...document.querySelectorAll(`${l} .btn-user-cancel`)].map((b) => b.className + ' vis=' + (b.getClientRects().length > 0)),
    modal: document.querySelectorAll('.modal').length, scrollY: window.scrollY,
    top: (() => { const r = document.querySelector(`${l} .btn-nav-back`)?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round) : null; })(),
    hit: (() => { const r = document.querySelector(`${l} .btn-nav-back`)?.getBoundingClientRect(); if (!r) return null; const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e ? e.tagName + '.' + e.className : null; })(),
  }), L);
  const tryBack = async (label) => {
    const info = await backInfo();
    await page.locator(`${L} .btn-nav-back`).click();
    const back = await page.getByRole('button', { name: 'Play', exact: true }).waitFor({ timeout: 8000 }).then(() => true, () => false);
    check(`probe ${label}`, back, { info, after: await backInfo() });
  };
  await mainMenu();
  await inApp(page, (s) => s.App.showShop());
  await page.waitForSelector(`${L} .shop-menu`);
  await page.waitForTimeout(1500);
  await tryBack('1: back straight after opening');
  await mainMenu();
  await inApp(page, (s) => s.App.showShop());
  await page.waitForSelector(`${L} .shop-menu`);
  await page.waitForTimeout(1500);
  await page.locator(`${L} .btn-redeem-gift-code`).click();
  await page.locator('#app-redeem-gift-code').waitFor({ state: 'visible' });
  const gc = page.locator('#app-redeem-gift-code').locator('.btn-user-cancel, .cancel, button:has-text("Cancel")').locator('visible=true').first();
  const gcInfo = await gc.evaluate((b) => b.outerHTML.slice(0, 200));
  await gc.click();
  await page.waitForTimeout(1500);
  console.log('gift cancel button', gcInfo);
  await tryBack('2: back after gift code open/close');
  step = 'end';
  fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify({ results, errors }, null, 2));
  console.log('ERRORS', JSON.stringify(errors, null, 2));
});
