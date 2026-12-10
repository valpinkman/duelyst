// Hand check of PR #104 (game layout on Lit, `<duelyst-game>` in GameShell), headless, muted.
// usage: node hand-check.mjs <baseUrl> <outDir>   (cwd = a duelyst worktree, for its helpers)
// Real mouse for the dialog, the cards, the END TURN button and the menu; SDK / view
// methods for the things the brief allows (followup, timer) and for waiting.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const WT = process.cwd();
const require = createRequire(path.join(WT, 'package.json'));
const { chromium, devices } = require('@playwright/test');
const session = await import(path.join(WT, 'test/e2e/helpers/session.mjs'));

const [baseUrl, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const results = {};
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

const browser = await chromium.launch({
  headless: true,
  args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

async function newPage() {
  const page = await browser.newPage({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => {
    let config;
    Object.defineProperty(window, 'CONFIG', {
      configurable: true,
      get: () => config,
      set: (v) => {
        config = v;
        if (v && typeof v === 'object') v.DEFAULT_MASTER_VOLUME = 0;
      },
    });
  });
  page.consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && page.consoleErrors.push(m.text().slice(0, 400)));
  page.on('pageerror', (e) => page.consoleErrors.push(`pageerror: ${String(e.stack || e).slice(0, 600)}`));
  return page;
}

let page = await newPage();
const shot = (name, p = page) => p.screenshot({ path: path.join(out, `${name}.png`) });

async function step(name, fn) {
  log('==', name);
  const before = page.consoleErrors.length;
  try {
    results[name] = await fn();
  } catch (e) {
    results[name] = { ok: false, error: String(e.stack || e) };
    await shot(`${name}-error`).catch(() => {});
  }
  const errs = page.consoleErrors.slice(before);
  if (errs.length) results[name].consoleErrors = errs;
  log(name, JSON.stringify(results[name]).slice(0, 1500));
}

const vis = (p, sel) =>
  p.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    let o = 1;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return {
      display: cs.display,
      visibility: cs.visibility,
      opacity: cs.opacity,
      effOpacity: Math.round(o * 100) / 100,
      box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      cls: e.className,
      text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 200),
      style: e.getAttribute('style'),
    };
  }, sel);

const sdk = () =>
  page.evaluate(() => {
    const gs = window.SDK.GameSession.getInstance();
    return {
      status: gs.getStatus(),
      myTurn: gs.getCurrentPlayerId() === gs.getMyPlayerId(),
      turns: gs.getNumberOfTurns?.() ?? null,
      hand: gs.getMyPlayer().getDeck().getCardsInHand().map((c) => (c ? c.getName() : null)),
    };
  });

/** Hand/mulligan card centres from the cocos nodes. */
const handSlots = () =>
  page.evaluate(() => {
    const layer = window.__duelystE2E.Scene.getInstance().getGameLayer();
    const nodes = layer.getBottomDeckLayer().getCardNodes();
    const canvas = document.querySelector('canvas').getBoundingClientRect();
    const ws = window.cc.winSize;
    return nodes.map((n) => {
      const c = n.convertToWorldSpaceAR(window.cc.p(0, 0));
      return {
        x: Math.round(canvas.x + (c.x / ws.width) * canvas.width),
        y: Math.round(canvas.y + canvas.height - (c.y / ws.height) * canvas.height),
        card: n.getSdkCard?.()?.getName?.() ?? null,
        idx: n.getHandIndex?.(),
        selected: n.getSelected?.(),
      };
    });
  });

const view = () => page.evaluate(() => window.NavigationManager.getInstance().getContentView()?.constructor?.name ?? null);
const waitMyTurn = () =>
  page.waitForFunction(
    () => {
      const gs = window.SDK.GameSession.getInstance();
      return gs.isActive() && gs.getCurrentPlayerId() === gs.getMyPlayerId();
    },
    null,
    { timeout: 180_000 },
  );
const PREVIEW = '.app-game-player-profile-preview';
const previews = () =>
  page.evaluate((sel) => {
    return [...document.querySelectorAll(sel)].map((e) => {
      const r = e.getBoundingClientRect();
      let o = 1;
      for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      const img = e.querySelector('img, [style*="background-image"]');
      return {
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        display: getComputedStyle(e).display,
        effOpacity: Math.round(o * 100) / 100,
        text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 200),
        img: img ? img.getAttribute('src') || img.getAttribute('style') : null,
        html: e.outerHTML.replace(/\s+/g, ' ').slice(0, 1200),
      };
    });
  }, PREVIEW);

try {
  await page.goto(baseUrl);
  await session.waitForClientBoot(page);
  await page.evaluate(() => (window.CONFIG.DEFAULT_MASTER_VOLUME = 0));
  const user = session.uniqueUsername('pr104h');
  await session.register(page, user, 'pr104-hand-check');
  await session.skipTutorialToMainMenu(page);
  log('registered', user);
  results.setupErrors = page.consoleErrors.slice();

  await page.evaluate(() => (window.CONFIG.EMOTE_DURATION = 30));
  await page.evaluate(() => window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Practice));
  await page.locator('li.deck-preview.f1.starter').click();
  await page.locator('li.ai-opponent').first().click();
  await page.getByRole('button', { name: /play practice/i }).click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().gameId !== 'N/A', null, { timeout: 120_000 });
  await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2500);

  // ---- a + f: mulligan --------------------------------------------------
  await step('a_mulligan', async () => {
    await page.mouse.move(640, 80);
    await page.waitForTimeout(500);
    const dialog = await vis(page, '#app-game-choose-hand');
    const confirm = await vis(page, '#app-game-choose-hand .confirm');
    const prev = await previews();
    await shot('a1-mulligan');
    const slots = await handSlots();
    return { dialog, confirm, previews: prev, slots, view: await view() };
  });

  await step('f_inspect_during_mulligan', async () => {
    const slots = await handSlots();
    const s = slots[1] ?? slots[0];
    const before = (await previews()).map((p) => p.effOpacity);
    await page.mouse.move(s.x, s.y, { steps: 5 });
    const samples = [];
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(150);
      samples.push((await previews()).map((p) => [p.effOpacity, p.display]));
    }
    await shot('f1-inspect-mulligan-card');
    const during = (await previews()).map((p) => p.effOpacity);
    await page.mouse.move(640, 80, { steps: 5 });
    const back = [];
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(200);
      back.push((await previews()).map((p) => [p.effOpacity, p.display]));
    }
    await shot('f2-after-inspect');
    const after = (await previews()).map((p) => p.effOpacity);
    return {
      ok: before.length > 0 && during.every((o) => o < 0.1) && after.every((o) => o > 0.9),
      hovered: s,
      before,
      during,
      after,
      samples,
      back,
    };
  });

  await step('a_replace_and_confirm', async () => {
    const slots = await handSlots();
    const s = slots[0];
    await page.mouse.click(s.x, s.y);
    await page.waitForTimeout(700);
    const mulligan = await page.evaluate(() =>
      window.__duelystE2E.Scene.getInstance().getGameLayer().getMulliganIndices(),
    );
    await page.mouse.move(640, 80);
    await page.waitForTimeout(400);
    await shot('a2-one-card-selected');
    const handBefore = (await sdk()).hand;
    const btn = await page.locator('#app-game-choose-hand .confirm').boundingBox();
    await page.mouse.click(btn.x + btn.width / 2, btn.y + btn.height / 2);
    const fade = [];
    const t0 = Date.now();
    for (let i = 0; i < 12; i++) {
      const v = await vis(page, '#app-game-choose-hand');
      fade.push([Date.now() - t0, v ? v.effOpacity : 'gone', v?.display]);
      if (i === 1) await shot('a3-confirm-fading');
      await page.waitForTimeout(100);
    }
    await page.waitForFunction(() => window.SDK.GameSession.getInstance().isActive(), null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const handAfter = (await sdk()).hand;
    const dialogAfter = await vis(page, '#app-game-choose-hand');
    const previewsAfter = await previews();
    await shot('a4-active');
    return {
      ok: mulligan.length === 1 && (!dialogAfter || dialogAfter.effOpacity === 0 || dialogAfter.display === 'none'),
      mulligan,
      handBefore,
      handAfter,
      fade,
      dialogAfter,
      previewsAfter: previewsAfter.map((p) => [p.effOpacity, p.display]),
    };
  });

  // ---- c: GLHF -----------------------------------------------------------
  await step('c_ai_glhf', async () => {
    const bubble = page.locator('.player-popover.opponent-player .emote-region > .emote.active');
    await bubble.waitFor({ timeout: 30_000 });
    const text = (await bubble.innerText()).trim();
    await shot('c-ai-glhf');
    return { ok: /glhf/i.test(text), text };
  });
  await page.evaluate(() => {
    window.CONFIG.EMOTE_DURATION = 3;
  });

  // ---- b: panels, bars, end turn ----------------------------------------
  await waitMyTurn();
  await page.waitForTimeout(2500);
  await step('b_active_game', async () => {
    await page.mouse.move(640, 300);
    await page.waitForTimeout(500);
    const parts = {};
    for (const sel of [
      '#app-game',
      '#app-game-content',
      '#app-game-topbar',
      '#app-game-bottombar',
      '.submit-turn',
      '.player.my-player',
      '.player.opponent-player',
      '.timer-container',
      '#app-game-choose-hand',
      '#app-game-starting-hand',
    ])
      parts[sel] = await vis(page, sel);
    await shot('b1-my-turn');
    const btn = parts['.submit-turn'];
    // hover the END TURN button with the mouse (plays the hover sfx path)
    const box = await page.locator('.submit-turn').boundingBox();
    const errsBefore = page.consoleErrors.length;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.waitForTimeout(600);
    const hover = await vis(page, '.submit-turn');
    await shot('b2-end-turn-hover');
    await page.mouse.move(640, 300, { steps: 5 });
    await page.waitForTimeout(400);
    const hoverErrors = page.consoleErrors.slice(errsBefore);
    // click it
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(
      () => {
        const gs = window.SDK.GameSession.getInstance();
        return gs.getCurrentPlayerId() !== gs.getMyPlayerId();
      },
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(700);
    const enemy = await vis(page, '.submit-turn');
    await shot('b3-enemy-turn');
    await waitMyTurn();
    await page.waitForTimeout(2500);
    const back = await vis(page, '.submit-turn');
    await shot('b4-my-turn-again');
    return {
      ok:
        /end turn/i.test(btn.text) &&
        /enemy turn/i.test(enemy.text) &&
        /end turn/i.test(back.text) &&
        hoverErrors.length === 0,
      parts,
      myTurn: { cls: btn.cls, text: btn.text },
      hover: { cls: hover.cls, text: hover.text },
      hoverErrors,
      enemy: { cls: enemy.cls, text: enemy.text },
      back: { cls: back.cls, text: back.text },
    };
  });

  // ---- d: followup -------------------------------------------------------
  await step('d_followup', async () => {
    await page.mouse.move(640, 300);
    const content0 = await vis(page, '#app-game-content');
    await page.evaluate(() => {
      const card = window.SDK.GameSession.getInstance().getMyPlayer().getDeck().getCardsInHand().find(Boolean);
      window.NavigationManager.getInstance().getContentView().onGameFollowupCardStart({ card });
    });
    await page.waitForTimeout(800);
    const prompt = await vis(page, '#app-followup');
    const content = await vis(page, '#app-game-content');
    const utility = await page.evaluate(() => {
      const u = window.NavigationManager.getInstance().getUtilityView();
      return u ? getComputedStyle(u.el).opacity + '/' + getComputedStyle(u.el).display : null;
    });
    await shot('d1-followup');
    await page.evaluate(() => window.NavigationManager.getInstance().getContentView().onGameFollowupCardStop({}));
    await page.waitForTimeout(1200);
    const prompt2 = await vis(page, '#app-followup');
    const content2 = await vis(page, '#app-game-content');
    const utility2 = await page.evaluate(() => {
      const u = window.NavigationManager.getInstance().getUtilityView();
      return u ? getComputedStyle(u.el).opacity + '/' + getComputedStyle(u.el).display : null;
    });
    await shot('d2-followup-stopped');
    return {
      ok:
        prompt && prompt.effOpacity > 0.9 && content.effOpacity < 0.1 &&
        (!prompt2 || prompt2.effOpacity === 0 || prompt2.display === 'none') && content2.effOpacity > 0.9,
      content0: content0.effOpacity,
      prompt,
      content: [content.effOpacity, content.display],
      utility,
      prompt2,
      content2: [content2.effOpacity, content2.display],
      utility2,
    };
  });

  // ---- e: turn timer -----------------------------------------------------
  await step('e_turn_timer', async () => {
    await page.evaluate(() => window.NavigationManager.getInstance().getContentView().updateTurnTimerBar(10));
    await page.waitForTimeout(500);
    const on = await vis(page, '.timer-container');
    const bar = await vis(page, '.timer-container .timer-bar');
    await shot('e1-timer');
    await page.evaluate(() => window.NavigationManager.getInstance().getContentView().hideTurnTimerBar());
    await page.waitForTimeout(800);
    const off = await vis(page, '.timer-container');
    await shot('e2-timer-hidden');
    return { ok: /active/.test(on.cls) && !/active/.test(off.cls), on, bar, off };
  });

  // ---- g: resize ---------------------------------------------------------
  await step('g_resize', async () => {
    const rows = [];
    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1600, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(2500);
      await page.evaluate(() => window.NavigationManager.getInstance().getContentView().updateTurnTimerBar(10));
      await page.waitForTimeout(500);
      const slots = await handSlots();
      const endTurn = await vis(page, '.submit-turn');
      const timer = await vis(page, '.timer-container');
      const lastSlot = slots.filter((s) => s.x > 0).sort((a, b) => b.x - a.x)[0];
      rows.push({
        vp,
        lastSlot,
        endTurn: endTurn.box,
        endTurnStyle: endTurn.style,
        bottombarStyle: (await vis(page, '#app-game-bottombar'))?.style,
        timer: timer.box,
        gapEndTurnToLastSlot: endTurn.box[0] - lastSlot.x,
        endTurnMidYMinusSlotY: endTurn.box[1] + endTurn.box[3] / 2 - lastSlot.y,
      });
      await shot(`g-resize-${vp.width}x${vp.height}`);
      await page.evaluate(() => window.NavigationManager.getInstance().getContentView().hideTurnTimerBar());
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(2000);
    const scale = rows[1].vp.width / rows[0].vp.width;
    const ok =
      Math.abs(rows[1].gapEndTurnToLastSlot - rows[0].gapEndTurnToLastSlot * scale) < 25 &&
      Math.abs(rows[1].endTurnMidYMinusSlotY - rows[0].endTurnMidYMinusSlotY * scale) < 25;
    return { ok, rows };
  });

  // ---- h: concede --------------------------------------------------------
  await step('h_concede', async () => {
    await page.mouse.move(640, 300);
    const menu = page.getByRole('button', { name: /^menu$/i }).or(page.locator('text=/^MENU$/')).first();
    let via = 'ui';
    try {
      await menu.click({ timeout: 5000 });
      await page.waitForTimeout(1000);
      await shot('h1-menu');
      await page.getByText(/^\s*(concede|end game)\s*$/i).locator('visible=true').first().click({ timeout: 5000 });
      await page.waitForTimeout(800);
      await shot('h2-concede-confirm');
      const confirm = page.getByRole('button', { name: /confirm|yes|concede/i }).locator('visible=true').first();
      if (await confirm.isVisible().catch(() => false)) await confirm.click({ timeout: 5000 });
    } catch (e) {
      via = `sdk (${String(e).slice(0, 120)})`;
      await page.evaluate(() => {
        const gs = window.SDK.GameSession.getInstance();
        gs.submitExplicitAction(gs.getMyPlayer().actionResign());
      });
    }
    await page.waitForFunction(() => window.SDK.GameSession.getInstance().isOver(), null, { timeout: 30_000 });
    const t = [];
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(1500);
      await shot(`h3-game-over-${i}`);
      t.push({
        s: i * 1.5,
        view: await view(),
        appGame: await page.evaluate(() => !!document.querySelector('#app-game')),
        bottombar: await page.evaluate(() => !!document.querySelector('#app-game-bottombar .submit-turn')),
      });
      if (i === 1) await shot('h3-game-over');
    }
    await shot('h4-after-game-over');
    // click through whatever comes next to reach the main menu
    const mainMenuPlay = page.getByRole('button', { name: 'Play', exact: true }).or(page.getByRole('button', { name: /play practice/i }));
    const snag = await page.getByText(/hit a snag/i).isVisible().catch(() => false);
    let reachedMenu = false;
    for (let i = 0; i < 30 && !reachedMenu; i++) {
      if (await mainMenuPlay.isVisible().catch(() => false)) reachedMenu = true;
      else {
        const b = page.getByRole('button', { name: /continue|got it|ok|main menu/i }).locator('visible=true').first();
        if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
        else await page.mouse.click(640, 400);
        await page.waitForTimeout(2000);
      }
    }
    await shot('h5-back-to-menu');
    const leftovers = await page.evaluate(() => ({
      appGame: !!document.querySelector('#app-game'),
      duelystGame: !!document.querySelector('duelyst-game'),
      timer: !!document.querySelector('.timer-container'),
      followup: !!document.querySelector('#app-followup'),
      previews: document.querySelectorAll('.app-game-player-profile-preview').length,
      tooltips: document.querySelectorAll('.tooltip').length,
    }));
    return { ok: reachedMenu && !leftovers.appGame && !leftovers.duelystGame, snag, via, timeline: t, reachedMenu, leftovers, view: await view() };
  });

  results.mainConsoleErrors = page.consoleErrors.slice();

  // ---- i: tutorial (fresh account) --------------------------------------
  await page.close();
  page = await newPage();
  await step('i_tutorial_lesson1', async () => {
    await page.goto(baseUrl);
    await session.waitForClientBoot(page);
    await page.evaluate(() => (window.CONFIG.DEFAULT_MASTER_VOLUME = 0));
    await session.register(page, session.uniqueUsername('pr104t'), 'pr104-hand-check');
    await page.waitForTimeout(1500);
    await page.locator('.lesson .image').first().click();
    const start = page.locator('.start').locator('visible=true').first();
    await start.waitFor({ timeout: 120_000 });
    await page.waitForTimeout(1500);
    const intro = await vis(page, '#app-game-custom-overlay-region');
    const introText = (await page.locator('#app-game-custom-overlay-region').innerText()).replace(/\s+/g, ' ').trim();
    await shot('i1-intro');
    await start.click();
    // first instruction
    const instr = [];
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(1500);
      const st = await page.evaluate(() => {
        const gs = window.SDK.GameSession.getInstance();
        const v = window.NavigationManager.getInstance().getContentView();
        return {
          status: gs.getStatus(),
          view: v?.constructor?.name,
          instruction: v?._currentInstructionShowing?.label ?? v?._currentInstructionLabels?.[0]?.label ?? null,
          bottombar: !!document.querySelector('#app-game-bottombar .submit-turn'),
          overlay: document.querySelector('#app-game-custom-overlay-region')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 80),
        };
      });
      instr.push(st);
      if (i === 3) await shot('i2-first-instruction');
    }
    await shot('i3-instructions');
    return { ok: !!introText && instr.some((s) => s.status === 'active'), intro, introText, instr };
  });

  await step('i_tutorial_quit', async () => {
    let via = 'ui';
    try {
      await page.getByRole('button', { name: /^menu$/i }).or(page.locator('text=/^MENU$/')).first().click({ timeout: 5000 });
      await page.waitForTimeout(1000);
      await shot('i4-menu');
      await page.getByText(/^\s*end game\s*$/i).locator('visible=true').first().click({ timeout: 5000 });
      await page.waitForTimeout(1000);
      await shot('i4b-end-game-confirm');
      const confirm = page.getByRole('button', { name: /confirm|yes|concede|quit|end game|ok/i }).locator('visible=true').first();
      if (await confirm.isVisible().catch(() => false)) await confirm.click({ timeout: 5000 });
    } catch (e) {
      via = `sdk (${String(e).slice(0, 120)})`;
      await page.evaluate(() => {
        const gs = window.SDK.GameSession.getInstance();
        gs.submitExplicitAction(gs.getMyPlayer().actionResign());
      });
    }
    await page.waitForTimeout(6000);
    await shot('i5-after-quit');
    return {
      ok: !(await page.evaluate(() => !!document.querySelector('#app-game'))),
      via,
      view: await view(),
      over: await page.evaluate(() => window.SDK.GameSession.getInstance().isOver?.()),
    };
  });

  // lesson 4 is the only lesson with a mulligan (requiredMulliganHandIndices [4])
  await step('i_tutorial_lesson4_mulligan', async () => {
    // back to the lessons screen first if not already there
    await page.waitForTimeout(2000);
    await page.evaluate(() => {
      const L = window.SDK.ChallengeFactory.getAllChallenges?.() ?? null;
      const lesson = (L || []).find((c) => /Lesson4|LessonFour/.test(c.type) || c.requiredMulliganHandIndices?.length);
      window.__lesson4 = lesson?.type ?? null;
      if (lesson) window.__duelystE2E.App._startGameWithChallenge(lesson);
    });
    const type = await page.evaluate(() => window.__lesson4);
    if (!type) return { ok: false, error: 'lesson 4 not found' };
    const start = page.locator('.start').locator('visible=true').first();
    await start.waitFor({ timeout: 120_000 });
    await page.waitForTimeout(1000);
    await start.click();
    await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    await page.mouse.move(640, 80);
    const hidden = await vis(page, '#app-game-choose-hand .confirm');
    await shot('i6-lesson4-mulligan-confirm-hidden');
    const slots = await handSlots();
    const req = slots.find((s) => s.idx === 4) ?? slots[4];
    await page.mouse.click(req.x, req.y);
    await page.waitForTimeout(800);
    await page.mouse.move(640, 80);
    await page.waitForTimeout(400);
    const shown = await vis(page, '#app-game-choose-hand .confirm');
    const mulligan = await page.evaluate(() => window.__duelystE2E.Scene.getInstance().getGameLayer().getMulliganIndices());
    await shot('i7-lesson4-mulligan-confirm-shown');
    await page.mouse.click(req.x, req.y);
    await page.waitForTimeout(800);
    await page.mouse.move(640, 80);
    const hiddenAgain = await vis(page, '#app-game-choose-hand .confirm');
    await page.mouse.click(req.x, req.y);
    await page.waitForTimeout(800);
    await page.mouse.move(640, 80);
    const btn = await page.locator('#app-game-choose-hand .confirm').boundingBox();
    await page.mouse.click(btn.x + btn.width / 2, btn.y + btn.height / 2);
    await page.waitForFunction(() => window.SDK.GameSession.getInstance().isActive(), null, { timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(3000);
    await shot('i8-lesson4-active');
    const st = await sdk();
    return {
      ok:
        hidden.effOpacity === 0 && /pointer-events: none/.test(hidden.style || '') &&
        shown.effOpacity > 0.9 && hiddenAgain.effOpacity === 0 && st.status === 'active',
      type,
      hidden: [hidden.effOpacity, hidden.style],
      shown: [shown.effOpacity, shown.style],
      hiddenAgain: [hiddenAgain.effOpacity, hiddenAgain.style],
      mulligan,
      status: st.status,
    };
  });
  results.tutorialConsoleErrors = page.consoleErrors.slice();
} catch (e) {
  results.fatal = String(e.stack || e);
  await shot('fatal').catch(() => {});
} finally {
  fs.writeFileSync(path.join(out, 'hand-check.json'), JSON.stringify(results, null, 2));
  log('DONE', JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v?.ok ?? (Array.isArray(v) ? v.length : v)]))));
  await browser.close();
}
