// Battle-map popover placement check (throwaway account). Not part of the suite.
import { test } from '@playwright/test';
import { register, skipTutorialToMainMenu, uniqueUsername, waitForClientBoot } from './helpers/session.mjs';
test('battle map popover', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('/');
  await waitForClientBoot(page);
  await register(page, uniqueUsername('bm98'), 'e2e-duelyst-pw');
  await skipTutorialToMainMenu(page);
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Ranked));
  await page.waitForFunction(() => window.NavigationManager.getInstance().getContentView()?.modeRegion?.currentView?.onChangeBattleMapPressed != null, null, { timeout: 60000 });
  await page.evaluate(() => window.NavigationManager.getInstance().getContentView().modeRegion.currentView.onChangeBattleMapPressed());
  await page.waitForTimeout(2500);
  const rect = (s) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), midY: +(r.y + r.height / 2).toFixed(1) }; }, s);
  const out = {
    popover: await rect('#app-change-battlemap .change-battlemap-popover'),
    arrow: await rect('#app-change-battlemap .change-battlemap-popover .tooltip-arrow'),
    random: await rect('#app-change-battlemap .cosmetic'),
    rootFont: await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
    errs,
  };
  await page.screenshot({ path: `${process.env.OUTDIR}/${process.env.LABEL}-battlemap.png` });
  await page.locator('#app-change-battlemap .cosmetic').nth(1).hover();
  await page.waitForTimeout(3000);
  out.popoverAfterHoverAnd5s = await rect('#app-change-battlemap .change-battlemap-popover');
  console.log('RESULT ' + process.env.LABEL + ' ' + JSON.stringify(out));
  // RANDOM submits
  const respP = page.waitForResponse((r) => r.url().includes('/battle_map'), { timeout: 15000 }).catch(() => null);
  await page.locator('#app-change-battlemap .cosmetic').first().click();
  const resp = await respP;
  await page.waitForTimeout(500);
  const ok = await page.locator('#app-change-battlemap .prompt-success.active').isVisible().catch(() => false);
  await page.screenshot({ path: `${process.env.OUTDIR}/${process.env.LABEL}-battlemap-random.png` });
  console.log('RANDOM ' + process.env.LABEL + ' ' + JSON.stringify({ status: resp && resp.status(), url: resp && resp.url(), success: ok, popoverGone: (await page.locator('.change-battlemap-popover').count()) === 0, errs }));
});
