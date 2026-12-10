// Hand check of PR #100 (player panels on Lit), driven headless, muted.
// usage: node hand-check.mjs <baseUrl> <outDir> [portraitOnly]   (cwd = a duelyst worktree)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const WT = process.cwd();
const require = createRequire(path.join(WT, 'package.json'));
const { chromium, devices } = require('@playwright/test');
const session = await import(path.join(WT, 'test/e2e/helpers/session.mjs'));
const consoleH = await import(path.join(WT, 'test/e2e/helpers/console.mjs'));

const [baseUrl, out, mode] = process.argv.slice(2);
const portraitOnly = mode === 'portraitOnly';
fs.mkdirSync(out, { recursive: true });
const results = {};
const errorsByStep = {};
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

const browser = await chromium.launch({
  headless: true,
  args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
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
const errors = consoleH.watchConsole(page);
const allConsoleErrors = [];
page.on('console', (m) => m.type() === 'error' && allConsoleErrors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => allConsoleErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
const drain = (step) => {
  const e = consoleH.takeErrors(errors);
  if (e.length) errorsByStep[step] = e;
};
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

const MINE = '.player.my-player';
const OPP = '.player.opponent-player';

/** What a panel shows, read from the DOM. */
const panel = (sel) =>
  page.evaluate((s) => {
    const root = document.querySelector(s);
    if (!root) return null;
    const q = (x) => root.querySelector(x);
    const txt = (x) => q(x)?.textContent.replace(/\s+/g, ' ').trim();
    const vis = (x) => {
      const e = q(x);
      if (!e) return null;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return {
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      };
    };
    return {
      id: root.id,
      classes: root.className,
      transform: root.style.transform,
      name: txt('.user-name'),
      hp: txt('.general-hp'),
      mana: txt('.mana-count'),
      icons: [...root.querySelectorAll('.mana-icons > .mana-icon')].map((e) =>
        e.className.replace('mana-icon', '').trim() || 'full',
      ),
      hand: txt('.hand-count'),
      deck: txt('.deck-count'),
      deckStyle: q('.deck')?.getAttribute('style'),
      handVis: vis('.hand'),
      deckVis: vis('.deck'),
      portraitStyle: q('.general-portrait-image')?.getAttribute('style'),
      portraitBox: vis('.general-portrait')?.box,
      connection: !!q('.connection-status'),
    };
  }, sel);

const sdk = () =>
  page.evaluate(() => {
    const gs = window.SDK.GameSession.getInstance();
    const me = gs.getMyPlayer();
    const opp = gs.getOpponentPlayerOfPlayerId(me.getPlayerId());
    const hand = me.getDeck().getCardsInHand();
    return {
      myTurn: gs.getCurrentPlayerId() === me.getPlayerId(),
      turn: gs.getNumberOfTurns?.() ?? null,
      me: {
        mana: me.getRemainingMana(),
        max: me.getMaximumMana(),
        hp: gs.getGeneralForPlayerId(me.getPlayerId()).getHP(),
        deck: me.getDeck().getNumCardsInDrawPile?.() ?? null,
        hand: hand.filter((c) => c != null).length,
      },
      opp: {
        hp: gs.getGeneralForPlayerId(opp.getPlayerId()).getHP(),
        mana: opp.getRemainingMana(),
        max: opp.getMaximumMana(),
      },
      handCards: hand.map((c, i) =>
        c == null ? null : { i, name: c.getName(), cost: c.getManaCost(), unit: c.getType?.() },
      ),
    };
  });

/** The shell (Marionette view) for my player or the opponent. */
const shellState = (which) =>
  page.evaluate((w) => {
    const game = window.NavigationManager.getInstance().getContentView();
    const regions = [game.player1Region, game.player2Region].map((r) => r.currentView);
    const v = regions.find((x) => x.el.classList.contains(w));
    return {
      inspecting: v.inspectingCard?.getName?.() ?? null,
      selected: v.selectedCard?.getName?.() ?? null,
    };
  }, which);

async function step(name, fn) {
  log('==', name);
  try {
    results[name] = await fn();
  } catch (e) {
    results[name] = { ok: false, error: String(e.stack || e) };
    await shot(`${name}-error`).catch(() => {});
  }
  drain(name);
  log(name, JSON.stringify(results[name]));
}

const waitMyTurn = () =>
  page.waitForFunction(
    () => {
      const gs = window.SDK.GameSession.getInstance();
      return gs.getCurrentPlayerId() === gs.getMyPlayerId();
    },
    null,
    { timeout: 180_000 },
  );

const endTurn = () =>
  page.evaluate(() => {
    const gs = window.SDK.GameSession.getInstance();
    gs.submitExplicitAction(gs.actionEndTurn());
  });

/** Hand slot centres, from the cocos nodes (fallback: measured screen slots). */
async function handSlots() {
  return page.evaluate(() => {
    const layer = window.__duelystE2E.Scene.getInstance().getGameLayer();
    const bottom = layer.getBottomDeckLayer?.() ?? layer.bottomDeckLayer;
    const nodes = bottom?.getCardNodes?.() ?? bottom?.cardNodes ?? [];
    const canvas = document.querySelector('canvas').getBoundingClientRect();
    const winSize = window.cc.winSize;
    return nodes.map((n) => {
      const p = n.convertToWorldSpace(window.cc.p(0, 0));
      const sz = n.getContentSize?.() ?? { width: 0, height: 0 };
      // anchor is usually centre for these nodes: convertToWorldSpaceAR is the centre
      const c = n.convertToWorldSpaceAR ? n.convertToWorldSpaceAR(window.cc.p(0, 0)) : p;
      return {
        x: canvas.x + (c.x / winSize.width) * canvas.width,
        y: canvas.y + canvas.height - (c.y / winSize.height) * canvas.height,
        card: n.getSdkCard?.()?.getName?.() ?? null,
      };
    });
  });
}

try {
  await page.goto(baseUrl);
  await session.waitForClientBoot(page);
  await page.evaluate(() => (window.CONFIG.DEFAULT_MASTER_VOLUME = 0));
  const user = session.uniqueUsername('pr100h');
  await session.register(page, user, 'pr100-hand-check');
  await session.skipTutorialToMainMenu(page);
  log('registered', user);
  drain('setup');

  await page.evaluate(() => (window.CONFIG.EMOTE_DURATION = 30));
  await page.evaluate(() => window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Practice));
  await page.locator('li.deck-preview.f1.starter').click();
  await page.locator('li.ai-opponent').first().click();
  await page.getByRole('button', { name: /play practice/i }).click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().gameId !== 'N/A', null, {
    timeout: 120_000,
  });
  await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: /confirm/i }).locator('visible=true').first().click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().getStatus() === 'active', null, {
    timeout: 60_000,
  });
  log('in game');
  drain('start game');

  if (portraitOnly) {
    await page.waitForTimeout(3000);
    results.portrait = { mine: await panel(MINE), opp: await panel(OPP) };
    await shot('portrait');
    throw 'done';
  }

  await step('g_ai_glhf', async () => {
    const bubble = page.locator('.player-popover.opponent-player .emote-region > .emote.active');
    await bubble.waitFor({ timeout: 30_000 });
    const text = (await bubble.innerText()).trim();
    // the bubble sits over the opponent's general (its panel)
    const b = await bubble.boundingBox();
    const p = (await panel(OPP)).portraitBox;
    await shot('g-ai-glhf');
    return { ok: /glhf/i.test(text), text, bubbleBox: b, opponentPortraitBox: p };
  });
  await page.evaluate(() => {
    window.CONFIG.EMOTE_DURATION = 3;
    const game = window.NavigationManager.getInstance().getContentView();
    for (const r of [game.player1Region, game.player2Region]) r.currentView?.popoverView?.stopShowingEmote();
  });
  await page.waitForTimeout(1500);

  await step('a_panels', async () => {
    await page.waitForTimeout(1000);
    const mine = await panel(MINE);
    const opp = await panel(OPP);
    const s = await sdk();
    await shot('a-panels');
    const okMine = mine.hp === '25' && /^2 \/ 2$/.test(mine.mana) && mine.icons.length > 0 && !!mine.name;
    const okOpp = opp.hp === '25' && !!opp.name && opp.icons.length > 0;
    // my deck count sits under the hand, bottom-left; the opponent's does not move
    const deckUnderHand = mine.deckVis && mine.deckVis.box[1] > 600;
    return { ok: okMine && okOpp && deckUnderHand, deckUnderHand, mine, opp, sdk: s };
  });

  await step('b_hover_portrait', async () => {
    await page.mouse.move(5, 5);
    await page.waitForTimeout(300);
    const before = await panel(MINE);
    const box = await page.locator(`${MINE} .general-portrait`).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(500);
    const during = await panel(MINE);
    await shot('b-hover-portrait');
    await page.mouse.move(640, 360);
    await page.waitForTimeout(500);
    const after = await panel(MINE);
    const obox = await page.locator(`${OPP} .general-portrait`).boundingBox();
    const oppBefore = await panel(OPP);
    await page.mouse.move(obox.x + obox.width / 2, obox.y + obox.height / 2);
    await page.waitForTimeout(700);
    const oppDuring = await panel(OPP);
    await shot('b-hover-opponent-portrait');
    await page.mouse.move(640, 360);
    await page.waitForTimeout(700);
    const oppAfter = await panel(OPP);
    const opp = { before: { cls: oppBefore.classes, hand: oppBefore.handVis.opacity, deck: oppBefore.deckVis.opacity }, during: { cls: oppDuring.classes, hand: oppDuring.handVis.opacity, deck: oppDuring.deckVis.opacity, deckText: oppDuring.deck }, after: { cls: oppAfter.classes, deck: oppAfter.deckVis.opacity } };
    const has = (p) => p.classes.includes('show-player-details');
    const showPref = await page.evaluate(() =>
      window.ProfileManager ? window.ProfileManager.getInstance().profile.get('showPlayerDetails') : 'n/a',
    );
    return {
      ok: !has(before) && has(during) && !has(after) && oppDuring.deckVis.opacity === '1' && oppAfter.deckVis.opacity !== '1',
      opp,
      mineDeckVis: during.deckVis,
      before: { cls: before.classes, hand: before.handVis },
      during: { cls: during.classes, hand: during.hand, deck: during.deck, handVis: during.handVis },
      after: { cls: after.classes, hand: after.handVis },
      showPref,
    };
  });

  await waitMyTurn();
  await page.waitForTimeout(2000);

  await step('c_mana_cost_and_play', async () => {
    const s = await sdk();
    const slots = await handSlots();
    const cards = s.handCards.filter(Boolean);
    const affordable = cards.find((c) => c.cost > 0 && c.cost <= s.me.mana && c.unit !== undefined);
    const unaffordable = cards.find((c) => c.cost > s.me.mana);
    const out = { sdk: s, slots };
    const slotFor = (c) => slots[c.i];

    if (unaffordable && slotFor(unaffordable)) {
      const p = slotFor(unaffordable);
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(700);
      out.hoverUnaffordable = { card: unaffordable, shell: await shellState('my-player'), panel: (await panel(MINE)).icons };
      await shot('c1-hover-unaffordable');
      await page.mouse.move(640, 300);
      await page.waitForTimeout(500);
      out.afterLeave = (await panel(MINE)).icons;
    }
    if (affordable && slotFor(affordable)) {
      const p = slotFor(affordable);
      await page.mouse.move(p.x, p.y);
      await page.waitForTimeout(700);
      out.hoverAffordable = { card: affordable, shell: await shellState('my-player'), panel: (await panel(MINE)).icons };
      await shot('c2-hover-affordable');
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.mouse.up();
      await page.waitForTimeout(700);
      out.selected = { shell: await shellState('my-player'), panel: (await panel(MINE)).icons };
      await shot('c3-selected');
    }
    // play the affordable card through the SDK at a valid target
    const before = await panel(MINE);
    const played = await page.evaluate((idx) => {
      const gs = window.SDK.GameSession.getInstance();
      const me = gs.getMyPlayer();
      const card = me.getDeck().getCardsInHand()[idx];
      const pos = card.getValidTargetPositions()[0];
      if (!pos) return { error: 'no target' };
      gs.submitExplicitAction(me.actionPlayCardFromHand(idx, pos.x, pos.y));
      return { name: card.getName(), pos };
    }, affordable?.i ?? -1);
    await page.waitForTimeout(3000);
    await page.mouse.move(640, 300);
    await page.waitForTimeout(500);
    const after = await panel(MINE);
    await shot('c4-after-play');
    out.play = { played, before: { mana: before.mana, hand: before.hand, deck: before.deck, icons: before.icons }, after: { mana: after.mana, hand: after.hand, deck: after.deck, icons: after.icons }, sdkAfter: await sdk() };
    const hasCls = (icons, c) => (icons || []).some((x) => x.includes(c));
    out.ok =
      (!out.hoverUnaffordable || hasCls(out.hoverUnaffordable.panel, 'invalid')) &&
      (!out.hoverAffordable || hasCls(out.hoverAffordable.panel, 'select')) &&
      (!out.selected || hasCls(out.selected.panel, 'select')) &&
      before.mana !== after.mana &&
      before.hand !== after.hand;
    return out;
  });

  await step('d_end_turn', async () => {
    const before = { mine: await panel(MINE), opp: await panel(OPP) };
    await endTurn();
    await page.waitForFunction(
      () => document.querySelector('.player.opponent-player')?.classList.contains('current-player'),
      null,
      { timeout: 30_000 },
    );
    const during = { mine: await panel(MINE), opp: await panel(OPP) };
    await shot('d1-opponent-turn');
    await waitMyTurn();
    await page.waitForFunction(
      () => document.querySelector('.player.my-player')?.classList.contains('current-player'),
      null,
      { timeout: 30_000 },
    );
    await page.waitForTimeout(2500);
    const back = { mine: await panel(MINE), opp: await panel(OPP) };
    await shot('d2-my-turn-again');
    const cp = (p) => p.classes.includes('current-player');
    return {
      ok:
        cp(before.mine) && !cp(before.opp) && cp(during.opp) && !cp(during.mine) && cp(back.mine) &&
        back.mine.mana !== before.mine.mana,
      before: { mine: before.mine.mana, mineDeck: before.mine.deck, mineHand: before.mine.hand, oppHand: before.opp.hand, oppMana: before.opp.mana },
      during: { mine: during.mine.classes, opp: during.opp.classes },
      back: { mine: back.mine.mana, icons: back.mine.icons, mineDeck: back.mine.deck, mineHand: back.mine.hand, oppMana: back.opp.mana, oppIcons: back.opp.icons, oppHand: back.opp.hand, oppDeck: back.opp.deck },
      sdk: await sdk(),
    };
  });

  await step('e_general_hp', async () => {
    // march my general at theirs and hit it; end turns until either general's HP drops
    const log2 = [];
    for (let t = 0; t < 8; t++) {
      const s = await sdk();
      const shown = { mine: (await panel(MINE)).hp, opp: (await panel(OPP)).hp };
      log2.push({ t, sdkHp: [s.me.hp, s.opp.hp], shown });
      if (s.me.hp < 25 || s.opp.hp < 25) {
        await page.waitForTimeout(2500);
        const shown2 = { mine: (await panel(MINE)).hp, opp: (await panel(OPP)).hp };
        const s2 = await sdk();
        await shot('e-hp-changed');
        return {
          ok: shown2.mine === String(s2.me.hp) && shown2.opp === String(s2.opp.hp),
          sdkHp: { mine: s2.me.hp, opp: s2.opp.hp },
          shown: shown2,
          log: log2,
        };
      }
      const r = await page.evaluate(() => {
        const gs = window.SDK.GameSession.getInstance();
        const me = gs.getMyPlayer();
        const g = gs.getGeneralForPlayerId(me.getPlayerId());
        const eg = gs.getGeneralForPlayerId(gs.getOpponentPlayerOfPlayerId(me.getPlayerId()).getPlayerId());
        const board = gs.getBoard();
        const ep = eg.getPosition();
        const adj = () => Math.abs(g.getPosition().x - eg.getPosition().x) <= 1 && Math.abs(g.getPosition().y - eg.getPosition().y) <= 1;
        const tryAttack = () => {
          if (g.getCanAttack() && adj()) {
            gs.submitExplicitAction(g.actionAttack(eg));
            return true;
          }
          return false;
        };
        if (tryAttack()) return 'attacked';
        if (g.getCanMove()) {
          const moves = g.getMovementRange().getValidPositions(board, g);
          if (moves.length) {
            moves.sort((a, b) => Math.hypot(a.x - ep.x, a.y - ep.y) - Math.hypot(b.x - ep.x, b.y - ep.y));
            gs.submitExplicitAction(g.actionMove(moves[0]));
            return 'moved';
          }
        }
        return 'idle';
      });
      log2.push(r);
      await page.waitForTimeout(2500);
      if (r === 'moved') {
        const r2 = await page.evaluate(() => {
          const gs = window.SDK.GameSession.getInstance();
          const me = gs.getMyPlayer();
          const g = gs.getGeneralForPlayerId(me.getPlayerId());
          const eg = gs.getGeneralForPlayerId(gs.getOpponentPlayerOfPlayerId(me.getPlayerId()).getPlayerId());
          const gp = g.getPosition(), ep = eg.getPosition();
          if (g.getCanAttack() && Math.abs(gp.x - ep.x) <= 1 && Math.abs(gp.y - ep.y) <= 1) {
            gs.submitExplicitAction(g.actionAttack(eg));
            return 'attacked after move';
          }
          return `no attack: me ${gp.x},${gp.y} them ${ep.x},${ep.y}`;
        });
        log2.push(r2);
        await page.waitForTimeout(2500);
      }
      const s3 = await sdk();
      if (s3.me.hp < 25 || s3.opp.hp < 25) continue;
      await endTurn();
      await waitMyTurn();
      await page.waitForTimeout(2500);
    }
    return { ok: false, log: log2 };
  });

  await step('f_portrait_clicks', async () => {
    await page.mouse.move(640, 300);
    const myBox = await page.locator(`${MINE} .general-portrait`).boundingBox();
    await page.mouse.click(myBox.x + myBox.width / 2, myBox.y + myBox.height / 2);
    await page.waitForTimeout(800);
    const myOpen = await page.evaluate(
      () => !!document.querySelector('.player-popover.my-player .player-popover-container.active'),
    );
    const emotes = await page.$$eval('.player-popover.my-player .emote', (e) => e.length);
    await shot('f1-my-emote-picker');
    const canvas = await page.locator('canvas').first().boundingBox();
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.45);
    await page.waitForTimeout(600);
    const oppBox = await page.locator(`${OPP} .general-portrait`).boundingBox();
    await page.mouse.click(oppBox.x + oppBox.width / 2, oppBox.y + oppBox.height / 2);
    await page.waitForTimeout(800);
    const oppOpen = await page.evaluate(
      () => !!document.querySelector('.player-popover.opponent-player .player-popover-container.active'),
    );
    const oppText = await page
      .locator('.player-popover.opponent-player .player-popover-container')
      .innerText()
      .catch(() => '');
    await shot('f2-opponent-mute');
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.45);
    await page.waitForTimeout(600);
    return { ok: myOpen && emotes > 0 && oppOpen && /mute/i.test(oppText), myOpen, emotes, oppOpen, oppText: oppText.trim() };
  });

  await step('h_resize', async () => {
    const sizes = [
      { width: 1600, height: 900 },
      { width: 1024, height: 640 },
      { width: 1280, height: 720 },
    ];
    const rows = [];
    for (const vp of sizes) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(2000);
      const m = await panel(MINE);
      const o = await panel(OPP);
      const canvas = await page.locator('canvas').first().boundingBox();
      rows.push({ vp, canvas, mine: { transform: m.transform, portrait: m.portraitBox, deck: m.deckVis.box, deckStyle: m.deckStyle }, opp: { transform: o.transform, portrait: o.portraitBox } });
      await shot(`h-resize-${vp.width}x${vp.height}`);
    }
    // the panels follow the viewport: the opponent's portrait stays at the right edge, mine at the left
    const ok = rows.every((r) => r.mine.portrait[0] < r.vp.width * 0.2 && r.opp.portrait[0] > r.vp.width * 0.75 && r.mine.deck[1] > r.vp.height * 0.8);
    return { ok, rows };
  });
} catch (e) {
  if (e !== 'done') {
    results.fatal = String(e.stack || e);
    await shot('fatal').catch(() => {});
  }
} finally {
  drain('end');
  const final = { results, errorsByStep, allConsoleErrors };
  fs.writeFileSync(path.join(out, 'hand-check.json'), JSON.stringify(final, null, 2));
  log('DONE', JSON.stringify({ ok: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v?.ok])), errorsByStep }, null, 1));
  await browser.close();
}
