// PR #92 hand check (issue #90, dialog kit part 1). Not part of the suite.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { takeErrors, watchConsole } from './helpers/console.mjs';
import { register, skipTutorialToMainMenu, uniqueUsername, waitForClientBoot } from './helpers/session.mjs';

const OUT = process.env.HAND_OUT;
const results = [];
let curStep = { set: null };
function check(group, item, ok, details) {
  if (curStep.set) curStep.set(`${group}: ${item}`);
  results.push({ group, item, ok: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${group}] ${item} :: ${JSON.stringify(details ?? null)}`);
}

test('pr92 hand check', async ({ page }) => {
  test.setTimeout(900_000);
  fs.mkdirSync(OUT, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const errors = watchConsole(page);
  const pageErrors = [];
  let step = 'boot';
  curStep.set = (v) => { step = 'after ' + v; };
  page.on('pageerror', (e) => { pageErrors.push(`[${step}] ${String(e)} :: ${(e.stack || '').slice(0, 600)}`); });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`CONSOLE-ERROR [${step}]`, m.text().slice(0, 300), JSON.stringify(m.location())); });

  await page.goto('/');
  await waitForClientBoot(page);
  const zeroed = await page.evaluate(() => {
    const keys = Object.keys(window.CONFIG).filter(
      (k) => /_(DURATION|DELAY)$/.test(k) && typeof window.CONFIG[k] === 'number',
    );
    for (const k of keys) window.CONFIG[k] = 0;
    return keys.length;
  });
  console.log('timings zeroed', zeroed);
  const user = uniqueUsername('hand92');
  await register(page, user, 'e2e-duelyst-pw');
  // real caller #1: the tutorial's skip goes through showDialogForConfirmation
  await page.locator('#button_skip').click();
  const skipDlg = page.locator('#app-confirm-dialog duelyst-confirm-dialog');
  await expect(skipDlg).toBeVisible();
  const skipText = await skipDlg.innerText();
  await shot('00-real-tutorial-skip-confirm');
  // put it back and let the helper drive the rest of the path
  await page.locator('#app-confirm-dialog .btn-group .cancel-dialog').click();
  await expect(skipDlg).toBeHidden();
  check('real flow', 'tutorial skip confirm opens (ConfirmDialogShell) and Cancel closes it', true, { text: skipText.replace(/\s+/g, ' ').trim() });
  await skipTutorialToMainMenu(page);
  check('real flow', 'tutorial skip confirm OK proceeds to the main menu', true, { user });
  await page.waitForTimeout(3000);
  const bootErrors = takeErrors(errors);
  console.log('boot/setup console errors', bootErrors);

  // ---- helpers ---------------------------------------------------------
  const show = (shell, opts) =>
    page.evaluate(
      ([name, o]) => {
        window.__evts = [];
        const v = new window.__duelystE2E.layouts[name](o);
        v.on('cancel', () => window.__evts.push('cancel'));
        v.on('confirm', () => window.__evts.push('confirm'));
        window.__view = v;
        window.NavigationManager.getInstance().showDialogView(v);
      },
      [shell, opts ?? {}],
    );
  const evts = () => page.evaluate(() => window.__evts.slice());
  const dialogOpen = () =>
    page.evaluate(() => {
      const v = window.__view;
      return !!(v && !v.isDestroyed && document.body.contains(v.el));
    });
  const settle = () => page.waitForTimeout(1200);
  const blurAll = () => page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const press = async (key) => {
    await blurAll();
    await page.keyboard.press(key);
  };
  const reset = () => page.evaluate(() => window.NavigationManager.getInstance().destroyDialogView());

  // ---- error dialog ----------------------------------------------------
  const E = 'Error dialog';
  await show('ErrorDialogShell', { message: 'Plain <b>bold part</b> and <i>italic</i>' });
  await settle();
  const ed = page.locator('#app-error-dialog duelyst-error-dialog');
  await expect(ed).toBeVisible();
  const title = (await ed.locator('.modal-title').innerText()).trim();
  check(E, 'default title "We hit a snag!"', title === 'We hit a snag!', { title });
  const bCount = await ed.locator('.modal-message b').count();
  const iCount = await ed.locator('.modal-message i').count();
  const msgText = (await ed.locator('.modal-message').innerText()).trim();
  check(E, 'HTML in message renders as HTML', bCount === 1 && iCount === 1 && !msgText.includes('<b>'), { bCount, iCount, msgText });
  await shot('01-error-default');

  const errorClose = async (label, act) => {
    await reset();
    await settle();
    await show('ErrorDialogShell', { message: label });
    await settle();
    await act();
    await settle();
    const e = await evts();
    const open = await dialogOpen();
    check(E, `${label}: closes and fires cancel`, !open && e.includes('cancel'), { open, evts: e });
  };
  await errorClose('X button', () => page.locator('#app-error-dialog .btn-cancel-primary').click());
  await errorClose('OK button', () => page.locator('#app-error-dialog .modal-footer .cancel-dialog').click());
  await errorClose('backdrop click', () => page.mouse.click(1200, 80));
  await errorClose('Escape key', () => press('Escape'));
  await errorClose('Enter key', () => press('Enter'));

  await reset();
  await settle();
  await show('ErrorDialogShell', { title: 'Custom title', message: 'bg', background: 'rgb(120, 0, 0)' });
  await settle();
  const bg = await page.locator('#app-error-dialog .dialog-background').evaluate((el) => ({
    inline: el.getAttribute('style'),
    computed: getComputedStyle(el).backgroundColor,
  }));
  check(E, 'custom background applied to .dialog-background', /rgb\(120, 0, 0\)/.test(bg.computed), bg);
  await shot('02-error-title-background');
  await reset();
  await settle();

  // ---- activity dialog -------------------------------------------------
  const A = 'Activity dialog';
  await show('ActivityDialogShell');
  await settle();
  const ad = page.locator('#app-activity-dialog duelyst-activity-dialog');
  await expect(ad).toBeVisible();
  const aText = (await ad.locator('.dialog-message').textContent()).trim();
  check(A, 'default text "One moment..."', aText === 'One moment...', { aText });
  const aCancel = await ad.locator('.cancel-dialog').count();
  check(A, 'no cancel button by default', aCancel === 0, { cancelButtons: aCancel });
  await shot('03-activity-default');
  await page.evaluate(() => window.NavigationManager.getInstance().destroyDialogView());
  await settle();
  check(A, 'NavigationManager.destroyDialogView closes it', !(await dialogOpen()), {});

  await show('ActivityDialogShell', { allowCancel: true });
  await settle();
  await shot('04-activity-cancel');
  await ad.locator('.cancel-dialog').click();
  await settle();
  {
    const e = await evts();
    const open = await dialogOpen();
    check(A, 'allowCancel: cancel button fires cancel and closes', !open && e.includes('cancel'), { open, evts: e });
  }
  await reset();
  await settle();

  // ---- confirm dialog --------------------------------------------------
  const C = 'Confirm dialog';
  await show('ConfirmDialogShell', { title: '<b>T</b> & co', message: '<i>m</i> <script>x</script>' });
  await settle();
  const cd = page.locator('#app-confirm-dialog duelyst-confirm-dialog');
  await expect(cd).toBeVisible();
  const ct = (await cd.locator('.modal-title').innerText()).trim();
  const cm = (await cd.locator('.modal-message').innerText()).trim();
  const cTags = await cd.locator('.modal-title b, .modal-message i, .modal-message script').count();
  check(C, 'title/message escaped as text', ct === '<b>T</b> & co' && cm === '<i>m</i> <script>x</script>' && cTags === 0, { ct, cm, cTags });
  const labels = (await cd.locator('.modal-footer .btn').allInnerTexts()).map((s) => s.trim());
  check(C, 'default button labels Cancel / OK', labels.join('|').toLowerCase() === 'cancel|ok', { labels });
  await shot('05-confirm-escaped');
  await reset();
  await settle();

  await show('ConfirmDialogShell', { title: 'Labelled', message: 'm', buttonLabel: 'Do it' });
  await settle();
  const labels2 = (await cd.locator('.modal-footer .btn').allTextContents()).map((s) => s.trim());
  check(C, 'buttonLabel replaces OK', labels2[1] === 'Do it' && labels2[0].toLowerCase() === 'cancel', { labels: labels2 });
  await shot('06-confirm-label');

  const confirmCase = async (label, act, want) => {
    await reset();
    await settle();
    await show('ConfirmDialogShell', { title: label, message: 'm' });
    await settle();
    await act();
    await settle();
    const e = await evts();
    const open = await dialogOpen();
    const other = want === 'cancel' ? 'confirm' : 'cancel';
    check(C, `${label}: fires ${want} and closes`, !open && e.includes(want) && !e.includes(other), { open, evts: e });
  };
  await confirmCase('Cancel button', () => page.locator('#app-confirm-dialog .btn-group .cancel-dialog').click(), 'cancel');
  await confirmCase('X button', () => page.locator('#app-confirm-dialog .btn-user-cancel').click(), 'cancel');
  await confirmCase('click outside the box', () => page.mouse.click(1200, 80), 'cancel');
  await confirmCase('Escape key', () => press('Escape'), 'cancel');
  await confirmCase('confirm button', () => page.locator('#app-confirm-dialog .confirm-dialog').click(), 'confirm');
  await confirmCase('Enter key', () => press('Enter'), 'confirm');
  await reset();
  await settle();

  // showDialogForConfirmation
  const pResolve = page.evaluate(() =>
    window.NavigationManager.getInstance().showDialogForConfirmation('t', 'm').then(() => 'resolved', () => 'rejected'),
  );
  await settle();
  await page.locator('#app-confirm-dialog .confirm-dialog').click();
  const r1 = await pResolve;
  check(C, 'showDialogForConfirmation resolves on confirm', r1 === 'resolved', { result: r1 });
  await settle();
  const pReject = page.evaluate(() =>
    window.NavigationManager.getInstance().showDialogForConfirmation('t', 'm').then(() => 'resolved', () => 'rejected'),
  );
  await settle();
  await page.locator('#app-confirm-dialog .btn-group .cancel-dialog').click();
  const r2 = await pReject;
  check(C, 'showDialogForConfirmation rejects on cancel', r2 === 'rejected', { result: r2 });
  await settle();
  check(C, 'no confirm dialog left after showDialogForConfirmation', !(await page.locator('#app-confirm-dialog').isVisible().catch(() => false)), {});

  // ---- real flow #2: settings > logout --------------------------------
  const R = 'real flow';
  await page.getByRole('button', { name: /settings/i }).first().click();
  await settle();
  await page.locator('.logout').first().click();
  await settle();
  const lt = (await cd.locator('.modal-title').innerText().catch(() => '')).trim();
  check(R, 'Settings > Logout opens the confirm dialog', lt === 'Are you sure you want to logout?', { title: lt });
  await shot('07-real-logout-confirm');
  await page.locator('#app-confirm-dialog .btn-group .cancel-dialog').click();
  await settle();
  const stillIn = await page.evaluate(() => !!window.ProfileManager.getInstance().get('id'));
  check(R, 'Logout confirm: Cancel closes it and keeps the session', stillIn && !(await page.locator('#app-confirm-dialog').isVisible().catch(() => false)), { stillIn });
  await page.locator('.logout').first().click();
  await settle();
  await page.locator('#app-confirm-dialog .confirm-dialog').click();
  await expect(page.getByRole('button', { name: /create account/i })).toBeVisible({ timeout: 60_000 });
  check(R, 'Logout confirm: OK logs out (login screen back)', true, {});
  await shot('08-real-logged-out');
  await page.waitForTimeout(2000);

  const consoleErrors = [...bootErrors, ...takeErrors(errors)];
  check('errors', '0 console errors / page errors', consoleErrors.length === 0 && pageErrors.length === 0, { consoleErrors, pageErrors });
  fs.writeFileSync(path.join(OUT, 'hand-check.json'), JSON.stringify({ user, results }, null, 2));
  expect(results.filter((r) => !r.ok)).toEqual([]);
});
