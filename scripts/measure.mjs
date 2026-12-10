// Measure the battle-map popover and the registration password tooltip on whatever build is served.
import { chromium, devices } from '@playwright/test';
const [base, user, label] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await b.newPage({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(base);
await page.waitForFunction(() => window.SDK?.GameSession != null, null, { timeout: 120000 });
await page.evaluate(() => { for (const k of Object.keys(window.CONFIG)) if (/_(DURATION|DELAY)$/.test(k) && typeof window.CONFIG[k] === 'number') window.CONFIG[k] = 0; });
const f = page.locator('#app-login');
await f.locator('.login-username').fill(user);
await f.locator('.login-password').fill('e2e-duelyst-pw');
await f.locator('button.login').click();
await page.waitForFunction(() => window.__duelystE2E.App.getIsLoggedIn(), null, { timeout: 120000 });
await page.evaluate(() => window.__duelystE2E.App.managersReadyDeferred.promise);
const play = page.getByRole('button', { name: 'Play', exact: true });
for (let i = 0; i < 60 && !(await play.isVisible().catch(() => false)); i++) {
  if (i === 5) await page.evaluate(() => window.__duelystE2E.App.main());
  const ok = page.getByRole('button', { name: /got it|^ok$/i }).locator('visible=true');
  if (await ok.count()) await ok.first().click().catch(() => {});
  await page.waitForTimeout(2000);
}
const rect = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), midY: +(r.y + r.height / 2).toFixed(1) }; }, sel);
// battle map
await page.evaluate(() => window.__duelystE2E.App.showPlay(window.SDK.PlayModes.Ranked));
await page.waitForFunction(() => window.NavigationManager.getInstance().getContentView()?.modeRegion?.currentView?.onChangeBattleMapPressed != null, null, { timeout: 60000 });
await page.evaluate(() => window.NavigationManager.getInstance().getContentView().modeRegion.currentView.onChangeBattleMapPressed());
await page.waitForTimeout(2500);
const bm = {
  popover: await rect('#app-change-battlemap .change-battlemap-popover'),
  arrow: await rect('#app-change-battlemap .change-battlemap-popover .tooltip-arrow'),
  random: await rect('#app-change-battlemap .cosmetic'),
  popoverClass: await page.evaluate(() => document.querySelector('#app-change-battlemap .change-battlemap-popover')?.className),
  popoverParent: await page.evaluate(() => { const t = document.querySelector('#app-change-battlemap .change-battlemap-popover'); return t && (t.parentElement.tagName + '.' + t.parentElement.className); }),
};
await page.screenshot({ path: `${process.env.OUTDIR}/${label}-battlemap.png` });
console.log(JSON.stringify({ label, bm }));
await page.evaluate(async () => { const n = window.NavigationManager.getInstance(); await n.destroyDialogView(); await n.destroyModalView(); });
// registration
await page.evaluate(() => window.Session.logout());
await page.waitForTimeout(4000);
if (!(await page.getByRole('button', { name: /create account/i }).isVisible().catch(() => false))) { console.log('login screen not visible after logout: reloading'); await page.screenshot({ path: `${process.env.OUTDIR}/${label}-after-logout.png` }); await page.reload(); await page.waitForFunction(() => window.SDK?.GameSession != null, null, { timeout: 120000 }); await page.waitForTimeout(3000); }
await page.evaluate(() => window.NavigationManager.getInstance().destroyModalView());
await page.getByRole('button', { name: /create account/i }).click();
await page.waitForSelector('#app-registration .form-control.password');
await page.waitForTimeout(800);
const pw = page.locator('#app-registration .form-control.password');
await pw.fill('short');
await pw.blur();
await page.waitForTimeout(800);
const reg = {
  tooltip: await rect('#app-registration .tooltip'),
  tooltipCount: await page.locator('#app-registration .tooltip').count(),
  password: await rect('#app-registration .form-control.password'),
  confirm: await rect('#app-registration .form-control.password-confirm'),
  tooltipPrevSibling: await page.evaluate(() => { const t = document.querySelector('#app-registration .tooltip'); const p = t?.previousElementSibling; return p ? p.tagName + '.' + p.className : null; }),
  tooltipParent: await page.evaluate(() => { const t = document.querySelector('#app-registration .tooltip'); return t ? t.parentElement.tagName + '.' + t.parentElement.className : null; }),
  tooltipStyle: await page.evaluate(() => document.querySelector('#app-registration .tooltip')?.getAttribute('style')),
};
await page.screenshot({ path: `${process.env.OUTDIR}/${label}-registration.png` });
console.log(JSON.stringify({ label, bm, reg, pageErrors: errs }, null, 1));
await b.close();
