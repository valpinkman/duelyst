// Portrait recheck: practice game, seat player 1, my turn; style attrs + shots.
// usage: node portrait.mjs <baseUrl> <outDir> <label>   (cwd = a duelyst worktree)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const WT = process.cwd();
const require = createRequire(path.join(WT, 'package.json'));
const { chromium, devices } = require('@playwright/test');
const session = await import(path.join(WT, 'test/e2e/helpers/session.mjs'));
const consoleH = await import(path.join(WT, 'test/e2e/helpers/console.mjs'));

const [baseUrl, out, label] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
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
const result = { label, attempts: [] };

async function startGame() {
  await page.evaluate(() => window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Practice));
  await page.locator('li.deck-preview.f1.starter').click();
  await page.locator('li.ai-opponent').first().click();
  await page.getByRole('button', { name: /play practice/i }).click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().gameId !== 'N/A', null, { timeout: 120_000 });
  await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: /confirm/i }).locator('visible=true').first().click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().getStatus() === 'active', null, { timeout: 60_000 });
}

try {
  await page.goto(baseUrl);
  await session.waitForClientBoot(page);
  const user = session.uniqueUsername('pr100p');
  await session.register(page, user, 'pr100-portrait');
  await session.skipTutorialToMainMenu(page);
  log('registered', user);

  await startGame();
  result.attempts.push(await page.evaluate(() => {
    const gs = window.SDK.GameSession.getInstance();
    return gs.getMyPlayerId() === gs.getPlayer1().getPlayerId() ? 1 : 2;
  }));
  // wait for my turn, then for the emotes and tips to clear
  await page.waitForFunction(() => {
    const gs = window.SDK.GameSession.getInstance();
    return gs.getCurrentPlayerId() === gs.getMyPlayerId();
  }, null, { timeout: 180_000 });
  await page.evaluate(() => {
    const game = window.NavigationManager.getInstance().getContentView();
    for (const r of [game.player1Region, game.player2Region]) r.currentView?.popoverView?.stopShowingEmote?.();
  });
  await page.waitForSelector('.player.my-player .general-portrait-image', { state: 'attached', timeout: 60_000 });
  await page.waitForSelector('.player.opponent-player .general-portrait-image', { state: 'attached', timeout: 60_000 });
  await page.mouse.move(640, 360);
  await page.waitForTimeout(8000);
  await page.evaluate(() => {
    const game = window.NavigationManager.getInstance().getContentView();
    for (const r of [game.player1Region, game.player2Region]) r.currentView?.popoverView?.stopShowingEmote?.();
  });
  await page.waitForTimeout(1500);

  result.seat = result.attempts.at(-1);
  result.panels = await page.evaluate(() =>
    ['.player.my-player', '.player.opponent-player'].map((s) => {
      const root = document.querySelector(s);
      const img = root.querySelector('.general-portrait-image');
      const r = img.getBoundingClientRect();
      return {
        sel: s,
        id: root.id,
        classes: root.className,
        style: img.getAttribute('style'),
        computed: getComputedStyle(img).backgroundImage,
        box: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      };
    }),
  );
  await page.screenshot({ path: path.join(out, `${label}-panels.png`) });
  await page.addStyleTag({ content: '#app-gamecanvas { visibility: hidden !important; }' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, `${label}-panels-nocanvas.png`) });
  for (const [i, p] of result.panels.entries()) {
    await page.screenshot({ path: path.join(out, `${label}-crop-${i === 0 ? 'mine' : 'opp'}.png`), clip: p.box });
  }
  result.errors = consoleH.takeErrors(errors);
} catch (e) {
  result.fatal = String(e.stack || e);
  await page.screenshot({ path: path.join(out, `${label}-fatal.png`) }).catch(() => {});
} finally {
  fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify(result, null, 2));
  log('DONE', JSON.stringify(result));
  await browser.close();
}
