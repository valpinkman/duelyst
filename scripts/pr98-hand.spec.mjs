// PR #98 hand check (issue #91, dialog kit part 2: form prompts). Not part of the suite.
// Dev stack (duelyst-ci) only; every account here is a throwaway registered by this run.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { register, skipTutorialToMainMenu, uniqueUsername, waitForClientBoot } from './helpers/session.mjs';

const OUT = process.env.HAND_OUT;
const EXISTING = process.env.EXISTING_USER; // an account that already exists, for "taken username"
const results = [];
let step = 'boot';
function check(group, item, ok, details) {
  step = `after ${group}: ${item}`;
  results.push({ group, item, ok: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${group}] ${item} :: ${JSON.stringify(details ?? null)}`);
}

test('pr98 hand check', async ({ page }) => {
  test.setTimeout(1_200_000);
  fs.mkdirSync(OUT, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR [${step}] ${String(e)} :: ${(e.stack || '').slice(0, 500)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/GPU stall|404 \(Not Found\)/.test(t)) return;
    errors.push(`CONSOLE [${step}] ${t.slice(0, 300)} ${JSON.stringify(m.location())}`);
  });

  const zero = () =>
    page.evaluate(() => {
      const keys = Object.keys(window.CONFIG).filter(
        (k) => /_(DURATION|DELAY)$/.test(k) && typeof window.CONFIG[k] === 'number',
      );
      for (const k of keys) window.CONFIG[k] = 0;
      return keys.length;
    });

  await page.goto('/');
  await waitForClientBoot(page);
  console.log('timings zeroed', await zero());
  const userA = uniqueUsername('hand98a');
  await register(page, userA, 'e2e-duelyst-pw');
  await skipTutorialToMainMenu(page);
  await page.waitForTimeout(3000);
  step = 'main menu';

  const nav = (fn, arg) =>
    page.evaluate(
      ([src, a]) => new Function(`return (${src})`)()(window.NavigationManager.getInstance(), a),
      [fn.toString(), arg],
    );
  const closeAll = () =>
    nav(async (n) => {
      await n.destroyDialogView();
      await n.destroyModalView();
    });
  const tipText = (sel, field) =>
    page
      .locator(`${sel} .tooltip[data-tip-for="${field}"] .tooltip-inner`)
      .textContent({ timeout: 1500 })
      .then((t) => t.trim())
      .catch(() => null);
  const phase = (sel) =>
    page.evaluate((s) => {
      const root = document.querySelector(s);
      if (!root) return 'gone';
      for (const p of ['form', 'submitted', 'success', 'error']) {
        if (root.querySelector(`.prompt-${p}.active`)) return p;
      }
      return 'none';
    }, sel);
  const isOpen = (sel) => page.evaluate((s) => !!document.querySelector(s), sel);
  const blurAll = () => page.evaluate(() => document.activeElement?.blur?.());

  // =================== change username ===================
  const U = 'Change username';
  const CU = '#app-change-username';
  const openProfileUsername = async () => {
    await closeAll();
    await nav((n) => n.getUtilityView().toggleProfile());
    await page.locator('duelyst-profile .change-username').click({ timeout: 30_000 });
    await page.locator(`${CU} .prompt-form.active`).waitFor();
  };
  // Escape cancels when not submitting
  await openProfileUsername();
  await page.waitForTimeout(800);
  await blurAll();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  check(U, 'Escape cancels when not submitting', !(await isOpen(CU)), {});
  await openProfileUsername();
  await shot('01-username-open');
  const uin = page.locator(`${CU} .form-control.username`);
  await uin.fill('a!');
  await uin.blur();
  const t1 = await tipText(CU, 'username');
  check(U, 'invalid name shows the tooltip', t1 === '3 to 18 alphanumeric characters', { tip: t1 });
  await shot('02-username-invalid');
  await uin.focus();
  await uin.press('End');
  await page.keyboard.type('x');
  const t2 = await page.locator(`${CU} .tooltip[data-tip-for="username"]`).count();
  await page.waitForTimeout(900);
  const t2b = await tipText(CU, 'username');
  check(U, 'typing clears the tooltip (re-validates 0.5 s later)', t2 === 0, { tooltipsRightAfterKeystroke: t2, after900ms: t2b });
  // hold the request so the submitting state is observable
  await page.route('**/session/change_username', async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
  });
  const newName = uniqueUsername('hand98n');
  await uin.fill(newName);
  await uin.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const ph1 = await phase(CU);
  const closeHidden = await page
    .locator(`${CU} .btn-user-cancel`)
    .evaluate((el) => getComputedStyle(el).display === 'none')
    .catch(() => null);
  await shot('03-username-submitting');
  check(U, 'Enter with a valid new name submits (one-moment panel)', ph1 === 'submitted', { phase: ph1 });
  check(U, 'close button hidden while submitting', closeHidden === true, { closeHidden });
  await blurAll();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(U, 'Escape ignored while submitting', (await isOpen(CU)) && (await phase(CU)) === 'submitted', { phase: await phase(CU) });
  await page.locator(`${CU} .prompt-success.active`).waitFor({ timeout: 15_000 });
  const tSuccess = Date.now();
  await shot('04-username-success');
  check(U, 'success panel shows', true, {});
  await page.waitForFunction((s) => !document.querySelector(s), CU, { timeout: 10_000 });
  const closedAfter = (Date.now() - tSuccess) / 1000;
  check(U, 'dialog closes ~3 s after success', closedAfter > 2 && closedAfter < 4.5, { seconds: closedAfter.toFixed(2) });
  await page.unroute('**/session/change_username');
  await page.waitForTimeout(1500);
  const shown = await page
    .locator('duelyst-profile .username-content')
    .first()
    .textContent()
    .then((t) => t.trim())
    .catch(() => null);
  check(U, 'profile shows the new name', shown === newName, { shown, newName });
  await shot('05-username-profile-updated');
  // already changed this month
  await page.locator('duelyst-profile .change-username').click();
  await page.waitForTimeout(1200);
  const okBtn = page.locator(`${CU} .prompt-cancel`);
  const okVisible = await okBtn.isVisible().catch(() => false);
  const noInput = (await page.locator(`${CU} .form-control.username`).count()) === 0;
  await shot('06-username-already-changed');
  check(U, 'already-changed-this-month variant shows OK (no input)', okVisible && noInput, { okVisible, noInput });
  await okBtn.click();
  await page.waitForTimeout(1200);
  check(U, 'OK closes it', !(await isOpen(CU)), {});
  await closeAll();

  // =================== change avatar ===================
  const P = 'Change avatar';
  const CP = '#app-change-portrait';
  const openAvatar = async () => {
    await closeAll();
    await nav((n) => n.getUtilityView().toggleProfile());
    await page.locator('duelyst-profile .change-portrait').click({ timeout: 30_000 });
    await page.locator(`${CP} .prompt-form.active`).waitFor();
    await page.waitForTimeout(800);
  };
  await openAvatar();
  await shot('07-avatar-open');
  const counts = await page.evaluate((s) => {
    const all = [...document.querySelectorAll(`${s} button.portrait`)];
    return {
      total: all.length,
      owned: all.filter((b) => !b.classList.contains('purchasable') && !b.classList.contains('disabled')).length,
      purchasable: all.filter((b) => b.classList.contains('purchasable')).length,
    };
  }, CP);
  console.log('portraits', counts);
  const imgBefore = await page.locator('duelyst-profile .change-portrait img').getAttribute('src').catch(() => null);
  const pReq = page.waitForResponse((r) => r.url().includes('/api/me/profile/portrait_id'), { timeout: 20_000 });
  const ownedBtn = page.locator(`${CP} button.portrait:not(.purchasable):not(.disabled)`).nth(counts.owned > 1 ? 1 : 0);
  const ownedId = await ownedBtn.getAttribute('data-cosmetic-id');
  await ownedBtn.click();
  await page.locator(`${CP} .prompt-success.active`).waitFor({ timeout: 15_000 });
  await shot('08-avatar-success');
  await page.waitForFunction((s) => !document.querySelector(s), CP, { timeout: 10_000 });
  const pResp = await pReq;
  const sent = JSON.parse(pResp.request().postData() || '{}');
  await page.waitForTimeout(800);
  const imgAfter = await page.locator('duelyst-profile .change-portrait img').getAttribute('src').catch(() => null);
  check(P, 'owned icon submits, success, profile portrait updated', pResp.status() === 200 && String(sent.portrait_id) === String(ownedId) && imgAfter !== imgBefore, { picked: ownedId, sent, status: pResp.status(), imgBefore, imgAfter });
  if (counts.purchasable > 0) {
    await openAvatar();
    await page.locator(`${CP} button.portrait.purchasable`).first().click();
    await page.locator('#confirm_purchase_dialog').waitFor({ timeout: 15_000 });
    await page.waitForTimeout(1000);
    await shot('09-avatar-purchase-confirm');
    const avatarGone = !(await isOpen(CP));
    check(P, 'purchasable icon opens the purchase confirm dialog', true, { avatarDialogReplaced: avatarGone });
    // cancel - never the .confirm button
    await page.locator('#confirm_purchase_dialog').getByRole('button', { name: /^cancel$/i }).click();
    await page.locator('#confirm_purchase_dialog').waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {});
    await page.locator(`${CP} .prompt-form.active`).waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(800);
    await shot('10-avatar-reopened');
    const purchaseGone = !(await isOpen('#confirm_purchase_dialog'));
    check(P, 'cancelling the purchase reopens the avatar dialog (no purchase made)', purchaseGone, { purchaseGone });
  } else {
    check(P, 'purchasable icon opens the purchase confirm dialog', false, { reason: 'no purchasable icon on this account' });
  }
  await closeAll();

  // =================== battle map ===================
  const B = 'Battle map';
  const CB = '#app-change-battlemap';
  // play > ranked deck select
  await closeAll();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(1500);
  const ranked = page.getByRole('button', { name: /^ranked$/i }).or(page.locator('.play-mode-ranked, [data-mode="ranked"]')).first();
  let viaButton = false;
  if (await ranked.isVisible().catch(() => false)) await ranked.click();
  else await page.evaluate(async () => { await window.NavigationManager.getInstance().destroyModalView(); return window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Ranked); });
  await page.waitForFunction(
    () => window.NavigationManager.getInstance().getContentView()?.modeRegion?.currentView?.onChangeBattleMapPressed != null,
    null,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(1500);
  const deckSel = page.locator('.battlemap-select');
  // spy: deck select re-renders its icon on the dialog's success
  await page.evaluate(() => {
    const ds = window.NavigationManager.getInstance().getContentView().modeRegion.currentView;
    window.__iconUpdates = 0;
    const orig = ds.updateSelectedBattlemapIcon;
    ds.updateSelectedBattlemapIcon = function () {
      window.__iconUpdates++;
      return orig.apply(this, arguments);
    };
  });
  if (await deckSel.isVisible().catch(() => false)) {
    await deckSel.click();
    viaButton = true;
  } else {
    await page.evaluate(() => window.NavigationManager.getInstance().getContentView().modeRegion.currentView.onChangeBattleMapPressed());
  }
  const tOpen = Date.now();
  await page.locator(`${CB} .prompt-form.active`).waitFor();
  const pop = page.locator(`${CB} [data-popover]`);
  const early = await pop.count();
  await pop.waitFor({ timeout: 5000 });
  const popAfter = (Date.now() - tOpen) / 1000;
  await page.waitForTimeout(300);
  const geo = await page.evaluate((s) => {
    const tip = document.querySelector(`${s} [data-popover]`).getBoundingClientRect();
    const rnd = document.querySelector(`${s} .cosmetic.clear-selection`).getBoundingClientRect();
    return { tipRight: tip.right, rndLeft: rnd.left, tipMidY: tip.top + tip.height / 2, rndMidY: rnd.top + rnd.height / 2 };
  }, CB);
  await shot('11-battlemap-popover');
  check(B, 'popover appears after ~1 s', early === 0 && popAfter >= 0.7 && popAfter < 2.5, { notThereAtOpen: early === 0, seconds: popAfter.toFixed(2), openedViaButton: viaButton });
  check(B, 'popover is left of the RANDOM button', geo.tipRight <= geo.rndLeft + 2 && Math.abs(geo.tipMidY - geo.rndMidY) < 6, geo);
  await page.locator(`${CB} .cosmetic.clear-selection`).click();
  await page.locator(`${CB} .prompt-success.active`).waitFor({ timeout: 15_000 });
  await shot('12-battlemap-success');
  check(B, 'picking RANDOM submits, success panel', true, {});
  await page.waitForFunction((s) => !document.querySelector(s), CB, { timeout: 10_000 });
  await page.waitForTimeout(500);
  const bm = await page.evaluate(() => ({
    updates: window.__iconUpdates,
    battleMapId: window.ProfileManager.getInstance().get('battle_map_id') ?? null,
    iconHidden: document.querySelector('.battlemap-select span.icon i')?.classList.contains('hidden') ?? null,
  }));
  check(B, "deck select's battle map icon updates (updateSelectedBattlemapIcon ran; RANDOM = ? icon)", bm.updates >= 1 && bm.battleMapId == null, bm);
  await closeAll();
  await page.evaluate(() => window.__duelystE2E.App._showMainMenu());
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor({ timeout: 30_000 });

  // =================== redeem gift code ===================
  const R = 'Redeem gift code';
  const CR = '#app-redeem-gift-code';
  const openRedeem = async () => {
    await closeAll();
    await page.evaluate(() => window.NavigationManager.getInstance().getUtilityView().toggleSettingsMenu());
    await page.locator('.redeem-gift-code').first().click({ timeout: 30_000 });
    await page.locator(`${CR} .prompt-form.active`).waitFor();
  };
  await openRedeem();
  const gin = page.locator(`${CR} .form-control.gift-code`);
  await gin.fill('ab');
  await gin.blur();
  const g1 = await tipText(CR, 'gift-code');
  await shot('13-redeem-short');
  check(R, '<3 chars shows the tooltip', g1 != null && g1.length > 0, { tip: g1 });
  await gin.fill('bogus-code-pr98');
  await page.waitForTimeout(700);
  const respP = page.waitForResponse((r) => r.url().includes('/api/me/gift_codes'), { timeout: 20_000 });
  await page.locator(`${CR} .prompt-submit`).click();
  const resp = await respP;
  let serverMsg = null;
  try {
    const j = await resp.json();
    serverMsg = j.message || j.error || null;
  } catch {}
  await page.locator(`${CR} .prompt-error.active`).waitFor({ timeout: 15_000 });
  const panelMsg = (await page.locator(`${CR} .prompt-error .error-message`).textContent()).trim();
  await shot('14-redeem-error');
  check(R, 'bogus code goes to the error panel with the server message', serverMsg != null && panelMsg === serverMsg, { status: resp.status(), serverMsg, panelMsg });
  await page.locator(`${CR} .prompt-form.active`).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(300);
  const g2 = await tipText(CR, 'gift-code');
  await shot('15-redeem-back-to-form');
  check(R, 'back to the form with the message as the field tooltip', g2 === panelMsg, { tip: g2 });
  await page.locator(`${CR} .form-control-buttons .btn-user-cancel`).click();
  await page.waitForTimeout(1200);
  check(R, 'Cancel button closes the modal', !(await isOpen(CR)), {});
  await closeAll();

  // =================== collection soft reset (throwaway account A) ===================
  const S = 'Collection soft reset';
  const CS = '#app-account-wipe';
  await page.evaluate(() => window.NavigationManager.getInstance().getUtilityView().toggleSettingsMenu());
  await page.waitForTimeout(800);
  const resetBtn = page.locator('.reset-inventory');
  const resetViaButton = await resetBtn.first().isVisible().catch(() => false);
  if (resetViaButton) await resetBtn.first().click();
  else await page.evaluate(() => window.NavigationManager.getInstance().getModalView().onResetAccountInventoryPressed());
  await page.locator(`${CS} .prompt-form.active`).waitFor();
  await shot('16-reset-open');
  const pin = page.locator(`${CS} .form-control.password`);
  await pin.fill('wrong-password-98');
  await page.waitForTimeout(700);
  const rRespP = page.waitForResponse((r) => r.url().includes('/soft_wipe'), { timeout: 20_000 });
  await page.locator(`${CS} .prompt-submit`).click();
  const rResp = await rRespP;
  let rMsg = null;
  try {
    rMsg = (await rResp.json()).message ?? null;
  } catch {}
  await page.locator(`${CS} .prompt-error.active`).waitFor({ timeout: 15_000 });
  const rPanel = (await page.locator(`${CS} .prompt-error .error-message`).textContent()).trim();
  await shot('17-reset-error');
  check(S, 'wrong password -> error panel', rResp.status() >= 400 && rPanel.length > 0, { status: rResp.status(), serverMsg: rMsg, panelMsg: rPanel, openedViaButton: resetViaButton });
  await page.locator(`${CS} .prompt-form.active`).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(300);
  const r2 = await tipText(CS, 'password');
  await shot('18-reset-tooltip');
  check(S, 'then the tooltip on the password field', r2 === rPanel, { tip: r2 });
  const resetCancel = page.locator(`${CS} .btn-user-cancel`).filter({ hasText: /cancel/i }).first();
  if (await resetCancel.isVisible().catch(() => false)) await resetCancel.click();
  else await page.locator(`${CS} .btn-user-cancel`).first().click();
  await page.waitForTimeout(1200);
  check(S, 'Cancel closes it', !(await isOpen(CS)), {});
  await closeAll();

  // =================== registration ===================
  const G = 'Registration';
  const CG = '#app-registration';
  await page.evaluate(() => window.Session.logout());
  await page.locator('#app-login').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /create account/i }).click();
  await page.locator(`${CG} .prompt-form.active`).waitFor();
  const f = (cls) => page.locator(`${CG} .form-control.${cls}`);
  // taken username
  await f('username').fill(EXISTING);
  await f('username').blur();
  await page.waitForTimeout(2500);
  const gu = await tipText(CG, 'username');
  await shot('19-reg-taken-username');
  check(G, 'taken username tooltip', gu != null && /exist|taken|use/i.test(gu), { tip: gu, tried: EXISTING });
  const fresh = uniqueUsername('hand98r');
  await f('username').fill(fresh);
  await f('username').blur();
  await page.waitForTimeout(1500);
  // short password
  await f('password').fill('short');
  await f('password').blur();
  const gp = await tipText(CG, 'password');
  await shot('20-reg-short-password');
  check(G, 'short password tooltip', gp != null && gp.length > 0, { tip: gp });
  // mismatch
  await f('password').fill('e2e-duelyst-pw');
  await f('password-confirm').fill('e2e-duelyst-px');
  await f('password-confirm').blur();
  const gc = await tipText(CG, 'password-confirm');
  await shot('21-reg-mismatch');
  check(G, 'mismatched passwords tooltip on the confirm field', gc != null && gc.length > 0, { tip: gc });
  // referral
  const refHiddenBefore = await page.locator(`${CG} #formGroupFriendReferralInput`).evaluate((el) => el.classList.contains('hide'));
  await page.locator(`${CG} #show_friend_referral_code_button`).click();
  await page.waitForTimeout(500);
  const refVisible = await page.locator(`${CG} .form-control.friend-referral-code`).isVisible();
  const btnHidden = await page.locator(`${CG} #formGroupFriendReferralButton`).evaluate((el) => el.classList.contains('hide'));
  await shot('22-reg-referral');
  check(G, '"did a friend refer you?" reveals the referral field', refHiddenBefore && refVisible && btnHidden, { refHiddenBefore, refVisible, btnHidden });
  // valid registration
  await f('password-confirm').fill('e2e-duelyst-pw');
  await f('password-confirm').blur();
  await page.waitForTimeout(800);
  await page.locator(`${CG} .prompt-submit`).click();
  await expect(page.getByText(/welcome to duelyst/i)).toBeVisible({ timeout: 120_000 });
  const who = await page.evaluate(() => window.ProfileManager.getInstance().get('username'));
  await shot('23-reg-logged-in');
  check(G, 'valid registration succeeds and logs in', who === fresh, { username: who });
  await page.waitForTimeout(2000);

  check('errors', '0 console / page errors', errors.length === 0, { errors });
  fs.writeFileSync(path.join(OUT, 'hand-check.json'), JSON.stringify({ accounts: { userA, renamedTo: newName, registered: fresh }, results }, null, 2));
  expect(results.filter((r) => !r.ok)).toEqual([]);
});
