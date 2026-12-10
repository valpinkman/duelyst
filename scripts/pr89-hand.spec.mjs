// Throwaway hand check for PR #89 (notifications on Lit). HAND_OUT = output dir, HAND_LABEL = build label.
import { test, expect, devices } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { takeErrors, watchConsole } from './helpers/console.mjs';
import { register, skipTutorialToMainMenu, uniqueUsername, waitForClientBoot } from './helpers/session.mjs';

const OUT = process.env.HAND_OUT;
const LABEL = process.env.HAND_LABEL || 'after';
const results = [];
function check(item, ok, details) {
  results.push({ item, ok: !!ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${item} :: ${JSON.stringify(details)}`);
}

async function newUser(browser, baseURL, prefix) {
  const context = await browser.newContext({ ...devices['Desktop Chrome'], baseURL });
  const page = await context.newPage();
  await page.goto('/');
  await waitForClientBoot(page);
  const username = uniqueUsername(prefix);
  await register(page, username, 'e2e-duelyst-pw');
  await page.waitForFunction(() => window.ChatManager.getInstance().isReady === true, null, { timeout: 60_000 });
  const userId = await page.evaluate(() => window.ProfileManager.getInstance().get('id'));
  return { context, page, username, userId };
}

test('pr89 hand check', async ({ page, browser }, testInfo) => {
  test.setTimeout(900_000);
  const baseURL = testInfo.project.use.baseURL;
  fs.mkdirSync(OUT, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const errors = watchConsole(page);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  const allErrors = [];

  await page.goto('/');
  await waitForClientBoot(page);
  const aName = uniqueUsername('n89a');
  await register(page, aName, 'e2e-duelyst-pw');
  await skipTutorialToMainMenu(page);
  await page.waitForFunction(() => window.ChatManager.getInstance().isReady === true, null, { timeout: 60_000 });
  const aId = await page.evaluate(() => window.ProfileManager.getInstance().get('id'));

  const B = await newUser(browser, baseURL, 'n89b');
  await B.page.waitForTimeout(2000);
  await page.evaluate((id) => window.ChatManager.getInstance().acceptBuddyInvite({ fromUserId: id }), B.userId);
  await page.waitForFunction((id) => window.ChatManager.getInstance().getBuddiesCollection().getPresenceCollection().some((p) => p.userId == id), B.userId, { timeout: 60_000 });
  await B.page.waitForFunction((id) => window.ChatManager.getInstance().getBuddiesCollection().getIsBuddyOnlineById(id), aId, { timeout: 60_000 });
  console.log('users', { aName, b: B.username });
  // whatever the buddy accept itself put up
  await page.evaluate(() => window.NotificationsManager.getInstance().dismissAllNotifications());
  await page.waitForTimeout(1000);
  allErrors.push(...takeErrors(errors));

  const vp = page.viewportSize();
  const box = (sel) => page.locator(sel).first().boundingBox();
  const M = 'window.NotificationsManager.getInstance()';

  // a. main notification
  await page.evaluate(() => window.NotificationsManager.getInstance().getMainNotifications().add({ message: 'Hand check: main notification' }));
  const mainRow = page.locator('#app-main-notifications .notification').filter({ hasText: 'Hand check: main notification' });
  await expect(mainRow).toBeVisible();
  const anim = await mainRow.evaluate((r) => {
    const names = [];
    for (const n of [r, ...r.querySelectorAll('*')]) {
      const a = getComputedStyle(n).animationName;
      if (a && a !== 'none') names.push(a);
      for (const x of n.getAnimations()) names.push('running:' + (x.animationName || 'anim'));
    }
    return [...new Set(names)];
  });
  await page.waitForTimeout(80);
  await shot('a1-main-entering');
  await page.waitForTimeout(1500);
  await shot('a2-main-shown');
  const mb = await mainRow.boundingBox();
  check('a. main notification top-left', mb && mb.x < vp.width / 2 && mb.y < vp.height / 3, { box: mb });
  check('a. entrance animation present', anim.some((n) => /showTopRightNotification/.test(n)), { anim });
  await mainRow.locator('.dismiss').click();
  await page.waitForTimeout(500);
  const aLeft = await page.evaluate(() => window.NotificationsManager.getInstance().getMainNotifications().length);
  check('a. X dismisses', (await mainRow.count()) === 0 && aLeft === 0, { domRows: await mainRow.count(), collection: aLeft });
  await shot('a3-main-dismissed');

  // b. invite with CTA sorts after main notifications; CTA accepts
  await page.evaluate(() => {
    const m = window.NotificationsManager.getInstance();
    window.__inv = m.getBuddyInviteNotifications().add({ type: 'buddy_invite', message: 'hand-invite wants to be your buddy', ctaTitle: 'Accept' });
    m.getMainNotifications().add({ message: 'Hand check: main after invite' });
    window.__ctaCalls = 0;
    const orig = m.acceptCTAForNotification;
    m.acceptCTAForNotification = function (n) { window.__ctaCalls++; window.__ctaModel = n; return orig.apply(this, arguments); };
  });
  await page.waitForTimeout(1500);
  const order = await page.$$eval('#app-main-notifications .notification', (rows) => rows.map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  check('b. invite listed after main notifications', order.length === 2 && /hand-invite/.test(order[1]), { order });
  await shot('b1-invite-last');
  await page.locator('#app-main-notifications .notification').filter({ hasText: 'hand-invite' }).locator('.cta-button').click();
  await page.waitForTimeout(500);
  const cta = await page.evaluate(() => ({
    calls: window.__ctaCalls,
    ctaClicked: window.__ctaModel ? window.__ctaModel.get('ctaClicked') : null,
    sameModel: window.__ctaModel === window.__inv,
    invitesLeft: window.NotificationsManager.getInstance().getBuddyInviteNotifications().length,
  }));
  const inviteDom = await page.locator('#app-main-notifications .notification').filter({ hasText: 'hand-invite' }).count();
  check('b. CTA calls acceptCTAForNotification, ctaClicked, removed', cta.calls === 1 && cta.ctaClicked === true && cta.sameModel && cta.invitesLeft === 0 && inviteDom === 0, { ...cta, inviteDom });
  await shot('b2-cta-accepted');
  await page.evaluate(() => window.NotificationsManager.getInstance().dismissAllNotifications());
  await page.waitForTimeout(500);

  // c. quest progress banner
  const qDur = await page.evaluate(() => window.CONFIG.QUEST_NOTIFICATION_DURATION);
  const qFade = await page.evaluate(() => window.CONFIG.QUEST_NOTIFICATION_FADE_DURATION);
  const addQuest = (title) => page.evaluate((title) => window.NotificationsManager.getInstance().getQuestProgressNotifications().add({ type: 'quest_progress', title, quest_instructions: 'Win 2 games with any faction', progress: 1, params: { completionProgress: 2 } }), title);
  const t0 = Date.now();
  await addQuest('Hand Quest');
  const qRow = page.locator('#app-quest-notifications .quest-notification');
  await expect(qRow).toBeVisible();
  await page.waitForTimeout(800);
  await shot('c1-quest');
  const qb = await qRow.boundingBox();
  const qCentre = qb && Math.abs(qb.x + qb.width / 2 - vp.width / 2) < vp.width * 0.1;
  check('c. quest banner centred', qCentre, { box: qb, viewport: vp });
  // sample opacity through the fade
  const samples = await qRow.evaluate((r, ms) => new Promise((res) => {
    const s = []; const start = performance.now();
    (function poll() {
      const el = document.querySelector('#app-quest-notifications .quest-notification');
      s.push({ t: Math.round(performance.now() - start), op: el ? +getComputedStyle(el).opacity : null });
      if (!el || performance.now() - start > ms) return res(s);
      setTimeout(poll, 25);
    })();
  }), (qDur + qFade + 1.5) * 1000);
  const gone = Date.now() - t0;
  const partial = samples.filter((s) => s.op != null && s.op > 0.02 && s.op < 0.98);
  const qLeft = await page.evaluate(() => window.NotificationsManager.getInstance().getQuestProgressNotifications().length);
  check('c. auto-dismiss after duration with fade', qLeft === 0 && partial.length > 0 && gone >= qDur * 1000, { durationS: qDur, fadeS: qFade, goneAfterMs: gone, fadeSamples: partial.slice(0, 6), lastSample: samples[samples.length - 1] });
  await addQuest('Hand Quest 2');
  await expect(qRow).toBeVisible();
  await page.waitForTimeout(500);
  await qRow.locator('.dismiss').click();
  await page.waitForTimeout(300);
  const q2 = await page.evaluate(() => window.NotificationsManager.getInstance().getQuestProgressNotifications().length);
  check('c. quest dismiss button works', q2 === 0 && (await qRow.count()) === 0, { collection: q2 });
  await shot('c2-quest-dismissed');

  // d. buddy messages
  const mDur = await page.evaluate(() => window.CONFIG.BUDDY_MESSAGES_PREVIEW_DURATION);
  const maxMsg = await page.evaluate(() => window.CONFIG.MAX_BUDDY_MESSAGES_TO_PREVIEW);
  const addMsg = (body, extra = {}) => page.evaluate(([body, extra]) => window.NotificationsManager.getInstance().getBuddyMessageNotifications().add({ type: 'buddy_message', body, fromId: 'hand-fake-buddy', ...extra }), [body, extra]);
  const msgRows = page.locator('#app-message-notifications .message');
  const t1 = Date.now();
  await addMsg('Hand message one');
  await expect(msgRows).toHaveCount(1);
  await page.waitForTimeout(600);
  await shot('d1-message');
  const mbx = await msgRows.first().boundingBox();
  check('d. bubble bottom-right', mbx && mbx.x > vp.width / 2 && mbx.y > vp.height / 2, { box: mbx });
  await page.waitForFunction(() => window.NotificationsManager.getInstance().getBuddyMessageNotifications().length === 0, null, { timeout: (mDur + 5) * 1000 });
  const mGone = Date.now() - t1;
  check('d. message auto-dismiss after preview duration', mGone >= mDur * 1000 && mGone < (mDur + 3) * 1000 && (await msgRows.count()) === 0, { durationS: mDur, goneAfterMs: mGone });
  for (const n of [1, 2, 3, 4]) { await addMsg(`Cap message ${n}`); await page.waitForTimeout(150); }
  await page.waitForTimeout(400);
  const capBodies = await msgRows.evaluateAll((rs) => rs.map((r) => r.querySelector('.message-content').textContent.trim()));
  check(`d. 4 messages keep only ${maxMsg}`, capBodies.length === maxMsg && !capBodies.includes('Cap message 1'), { shown: capBodies });
  await shot('d2-cap');
  await page.evaluate(() => window.NotificationsManager.getInstance().dismissAllBuddyNotifications());
  await page.waitForTimeout(400);

  // e. a real message from B shows a bubble on the main menu
  await page.evaluate(() => { window.CONFIG.BUDDY_MESSAGES_PREVIEW_DURATION = 60; });
  await B.page.evaluate(([id, body]) => window.ChatManager.getInstance().startConversation(id).sendMessage(body), [aId, 'hello from B (pr89 hand check)']);
  const realRow = msgRows.filter({ hasText: 'hello from B (pr89 hand check)' });
  let realShown = true;
  try { await expect(realRow).toBeVisible({ timeout: 30_000 }); } catch { realShown = false; }
  const realFrom = await page.evaluate(() => { const c = window.NotificationsManager.getInstance().getBuddyMessageNotifications(); return c.length ? c.last().get('fromId') : null; });
  const onMainMenu = await page.locator('#app-main-menu, .main-menu').first().isVisible().catch(() => false);
  check('e. real message from B shows a bubble on the main menu', realShown && realFrom == B.userId, { realFrom, bId: B.userId, onMainMenu });
  await shot('e1-real-message');

  // d. click a bubble from a real buddy -> buddy list with B selected
  await realRow.click();
  await page.waitForTimeout(2500);
  const sel = await page.evaluate(() => {
    const host = document.querySelector('duelyst-buddies');
    return {
      listOpen: !!host,
      activeRows: host ? [...host.querySelectorAll('.buddy.active .username-block')].map((n) => n.textContent.trim()) : [],
    };
  });
  check('d. clicking a buddy bubble opens buddy list with that buddy selected', sel.listOpen && sel.activeRows.includes(B.username), sel);
  await shot('d3-bubble-opens-buddy');
  await page.evaluate(() => window.NavigationManager.getInstance().destroyModalView());
  await page.evaluate(() => window.NotificationsManager.getInstance().dismissAllBuddyNotifications());
  await page.waitForTimeout(800);

  // d. WATCH fires start_replay and does not open the buddy list (the trigger is swallowed so no replay loads)
  await page.evaluate(() => {
    const bus = window.EventBus.getInstance();
    window.__busCalls = [];
    window.__origTrigger = bus.trigger;
    bus.trigger = function (name, payload) {
      if (typeof name === 'string' && /replay/.test(name)) { window.__busCalls.push({ name, payload }); return this; }
      return window.__origTrigger.apply(this, arguments);
    };
  });
  await addMsg('Watch this game', { fromId: B.userId, gameId: 'hand-game-id', generalId: await page.evaluate(() => window.SDK.Cards.Faction1.General) });
  await expect(msgRows.locator('.btn-watch-replay')).toBeVisible();
  await page.waitForTimeout(500);
  await shot('d4-watch-bubble');
  await msgRows.locator('.btn-watch-replay').click();
  await page.waitForTimeout(1500);
  const watch = await page.evaluate(() => ({
    calls: window.__busCalls,
    buddyListOpen: !!document.querySelector('duelyst-buddies'),
    modal: (() => { const v = window.NavigationManager.getInstance().getModalView(); return v ? v.constructor.name || 'view' : null; })(),
  }));
  await page.evaluate(() => { window.EventBus.getInstance().trigger = window.__origTrigger; });
  check('d. WATCH fires start_replay, does not open buddy list', watch.calls.length === 1 && watch.calls[0].name === 'start_replay' && watch.calls[0].payload.gameId === 'hand-game-id' && !watch.buddyListOpen, watch);
  await shot('d5-after-watch');
  await page.evaluate(() => window.NotificationsManager.getInstance().dismissAllNotifications());

  allErrors.push(...takeErrors(errors));
  check('f. zero console/page errors', allErrors.length === 0 && pageErrors.length === 0, { console: allErrors, page: pageErrors });

  fs.writeFileSync(path.join(OUT, 'hand-check.json'), JSON.stringify({ build: LABEL, users: { a: aName, b: B.username }, results }, null, 2));
  await B.context.close();
  expect(results.filter((r) => !r.ok).map((r) => r.item)).toEqual([]);
});
