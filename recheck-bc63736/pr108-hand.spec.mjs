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

  // (a) shop opens on spirit orbs; hint ~1 s later
  step = 'a';
  await mainMenu();
  await inApp(page, (s) => s.App.showShop());
  await page.waitForSelector(`${L} .shop-menu`);
  await page.locator(`${L} .shop-spirit-orbs-container .sub-category-menu`).waitFor({ state: 'visible' });
  const t0 = Date.now();
  const hintEarly = await page.locator(`${L} .spirit-orb-product-popover`).count();
  await page.waitForSelector(`${L} .spirit-orb-product-popover`, { timeout: 5000 }).catch(() => {});
  const hintAfterMs = Date.now() - t0;
  const ot = await orbTabs();
  const ha = await hint(ot.active[0]);
  const cat0 = await listState();
  check('a: opens on spirit orbs; orb hint appears ~1 s later', cat0.activeCategory[0] === 'spirit-orbs' && hintEarly === 0 && ha.tip && ha.count === 1 && ha.leftOfFirst && hintAfterMs > 400 && hintAfterMs < 3000, { activeCategory: cat0.activeCategory, orbTabs: ot, hintEarly, hintAfterMs, hint: ha });
  await shot('a-spirit-orbs');

  // (b) switch orb tab; hint moves to the new tab
  step = 'b';
  await page.locator(`${L} .shop-spirit-orbs-container .sub-category-menu li`).nth(1).click();
  const atClick = await page.locator(`${L} .spirit-orb-product-popover`).count();
  await page.waitForTimeout(1500);
  const ot1 = await orbTabs();
  const hb = await hint(ot1.active[0]);
  check('b: orb tab switches; hint re-shown on the new tab', ot1.active[0] === ot.tabs[1] && hb.tip && hb.count === 1 && hb.leftOfFirst && hb.vOverlap, { active: ot1.active, hintAtClick: atClick, hint: hb });
  await shot('b-orb-tab-1');
  await page.locator(`${L} .shop-spirit-orbs-container .sub-category-menu li`).nth(0).click();
  await page.waitForTimeout(500);

  // (c) every category shows its products
  step = 'c';
  const cats = ['emotes', 'profile-icons', 'card-backs', 'card-skins', 'battle-maps', 'bundles'];
  const perCat = {};
  for (const c of cats) {
    await pickCategory(c);
    perCat[c] = await listState();
    await shot(`c-${c}`);
  }
  check('c: each category activates and lists products', cats.every((c) => perCat[c].activeCategory.length === 1 && perCat[c].activeCategory[0] === c && perCat[c].items > 0), perCat);

  // (d) sub-category tab and back to the first (All)
  step = 'd';
  await pickCategory('emotes');
  const d0 = await listState();
  await page.locator(`${L} .sub-category-menu li`).nth(2).click();
  await page.waitForTimeout(600);
  const d1 = await listState();
  await shot('d-subcategory');
  await page.locator(`${L} .sub-category-menu li`).nth(0).click();
  await page.waitForTimeout(600);
  const d2 = await listState();
  check('d: sub-category filters; first tab restores the full list', d1.activeSub[0] === d0.subTabs[2] && d1.items > 0 && d1.items < d0.items && d2.activeSub[0] === d0.subTabs[0] && d2.items === d0.items, { tabs: d0.subTabs, all: d0.items, sub: { tab: d1.activeSub, items: d1.items }, back: { tab: d2.activeSub, items: d2.items } });

  // (e) search filters ~0.5 s after the last key
  step = 'e';
  await pickCategory('profile-icons');
  const e0 = await listState();
  await page.locator(`${L} .search-input-field`).pressSequentially('lyo');
  await page.waitForTimeout(150);
  const eEarly = await listState();
  await page.waitForTimeout(1000);
  const eLate = await listState();
  await shot('e-search');
  const clearBtn = page.locator(`${L} .search-clear`); const clearVisible = await clearBtn.isVisible(); if (clearVisible) await clearBtn.click(); else await page.locator(`${L} .search-input-field`).fill('');
  await page.waitForTimeout(1000);
  const eClear = await listState();
  const fieldAfterClear = await page.locator(`${L} .search-input-field`).inputValue();
  check('e: search filters after the debounce; clear restores', eEarly.items === e0.items && eLate.items > 0 && eLate.items < e0.items, { all: e0.items, at150ms: eEarly.items, at1150ms: eLate.items, afterClear: eClear.items, fieldAfterClear, clearVisible });

  // (f) wheel-scroll an overflowing product grid
  step = 'f';
  const scrollInfo = () =>
    page.evaluate((l) => {
      const region = document.querySelector(`${l} .shop-product-collection-region`);
      const inner = region?.querySelector(':scope > .scrollable-inner');
      const bar = region?.querySelector(':scope > .scrollable-bar-vertical');
      if (!inner) return { region: !!region, inner: false };
      return {
        scrollable: region.classList.contains('scrollable'),
        overflow: inner.scrollHeight > inner.clientHeight,
        scrollHeight: inner.scrollHeight,
        clientHeight: inner.clientHeight,
        scrollTop: Math.round(inner.scrollTop),
        barShown: !!bar && getComputedStyle(bar).display !== 'none' && bar.getBoundingClientRect().height > 0,
        barScrollTop: bar ? Math.round(bar.scrollTop) : null,
      };
    }, L);
  let fCat = null;
  let f0 = null;
  for (const c of ['emotes', 'card-skins', 'profile-icons', 'card-backs', 'battle-maps', 'bundles']) {
    await pickCategory(c);
    f0 = await scrollInfo();
    if (f0.overflow) {
      fCat = c;
      break;
    }
  }
  const box = await page.locator(`${L} .shop-product-collection-region`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(600);
  const f1 = await scrollInfo();
  await shot('f-scrolled');
  check('f: overflowing grid shows a scrollbar and wheel-scrolls', fCat && f0.barShown && f0.scrollTop === 0 && f1.scrollTop > 0 && f1.barScrollTop === f1.scrollTop, { category: fCat, before: f0, after: f1 });

  // (g) open a purchase on an unowned product, cancel
  step = 'g';
  await pickCategory('emotes');
  const unowned = page.locator(`${L} .product-list .shop-product-item:not(.purchased) .product-item-container`).first();
  await unowned.click();
  const dlg = page.locator('.prompt-modal').locator('visible=true').first();
  const dlgShown = await dlg.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
  const dlgText = dlgShown ? (await dlg.innerText()).replace(/\s+/g, ' ').slice(0, 200) : null;
  await shot('g-confirm');
  const errG = errors.length;
  const wG = await wallet();
  if (dlgShown) await dlg.locator('.cancel').locator('visible=true').first().click();
  await page.waitForTimeout(1200);
  const dlgGone = (await page.locator('.prompt-modal').locator('visible=true').count()) === 0;
  const wG2 = await wallet();
  check('g: purchase dialog opens on an unowned product; Cancel closes it, nothing spent', dlgShown && dlgGone && wG.gold === wG2.gold && errors.length === errG, { dlgText, dlgGone, wallet: wG2, newErrors: errors.slice(errG) });

  if (process.env.SKIP_H) console.log('SKIP h: no purchase this run');
  else {
  // (h) buy one 1-orb pack for gold
  step = 'h';
  await pickCategory('spirit-orbs');
  const wb = await wallet();
  const sb = await sidebar();
  const buy = page.locator(`${L} .shop-spirit-orbs-container .shop-spirit-orbs li.product-for-gold`).locator('visible=true').first();
  const productName = (await buy.locator('h2').textContent().catch(() => '')).trim();
  const priceText = (await buy.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120);
  let bought = false;
  if (wb.gold >= 100) {
    await buy.locator('.btn-buy').click();
    const confirm = page.locator('.prompt-modal .confirm').locator('visible=true').first();
    await confirm.waitFor({ state: 'visible', timeout: 15000 });
    await shot('h-confirm');
    await confirm.click();
    await page
      .waitForFunction((g) => window.InventoryManager.getInstance().walletModel.get('gold_amount') !== g, wb.gold, { timeout: 30000 })
      .catch(() => {});
    await page.waitForTimeout(2500);
    bought = true;
  }
  const wa = await wallet();
  const sa = await sidebar();
  await shot('h-after');
  check('h: buy one orb pack for gold; wallet and sidebar update', bought && wa.gold < wb.gold && wa.orbs === wb.orbs + 1 && Number(sa.gold) === wa.gold && Number(sa.orbs) === wa.orbs, { product: productName, priceText, walletBefore: wb, walletAfter: wa, sidebarBefore: sb, sidebarAfter: sa });

  }

  // (i) gift code button opens the dialog; close it
  step = 'i';
  await page.locator(`${L} .btn-redeem-gift-code`).click();
  const gift = page.locator('#app-redeem-gift-code');
  const giftShown = await gift.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
  await shot('i-gift-code');
  const giftCancel = gift.locator('.btn-user-cancel, .cancel, button:has-text("Cancel")').locator('visible=true').first();
  let closedBy = 'button';
  if (await giftCancel.count()) await giftCancel.click();
  else {
    closedBy = 'destroyModalView';
    await inApp(page, () => window.NavigationManager.getInstance().destroyModalView());
  }
  await page.waitForTimeout(1000);
  const giftGone = (await page.locator('#app-redeem-gift-code').locator('visible=true').count()) === 0;
  const shopStill = await page.locator(`${L} .shop-menu`).isVisible();
  check('i: gift code dialog opens and closes, shop still up', giftShown && giftGone && shopStill, { closedBy, shopStill });

  // (j) back button returns to the main menu
  step = 'j';
  await page.locator(`${L} .btn-user-cancel`).first().click();
  const back = await page.getByRole('button', { name: 'Play', exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
  const shopGone = !(await page.locator(`${L} .shop-menu`).isVisible().catch(() => false));
  await shot('j-main-menu');
  check('j: back button (after gift code dialog) returns to the main menu', back, { back, shopGone });

  step = 'end';
  fs.writeFileSync(path.join(OUT, 'hand-check.json'), JSON.stringify({ results, errors }, null, 2));
  console.log('ERRORS', JSON.stringify(errors, null, 2));
});
