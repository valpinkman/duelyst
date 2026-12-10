// Registration password tooltip, filled the instant the form is active (capture.mjs timing), then again 1.5 s later.
import { chromium, devices } from '@playwright/test';
const [base, label] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await b.newPage({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } });
await page.goto(base);
await page.waitForFunction(() => window.SDK?.GameSession != null, null, { timeout: 120000 });
await page.evaluate(() => { for (const k of Object.keys(window.CONFIG)) if (/_(DURATION|DELAY)$/.test(k) && typeof window.CONFIG[k] === 'number') window.CONFIG[k] = 0; });
await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}' }).catch(() => {});
await page.getByRole('button', { name: /create account/i }).click({ timeout: 60000 });
await page.waitForSelector('#app-registration .prompt-form.active');
const pw = page.locator('#app-registration .form-control.password');
await pw.fill('short');
await pw.blur();
const m = () => page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const q = e.getBoundingClientRect(); return { x: +q.x.toFixed(1), y: +q.y.toFixed(1), w: +q.width.toFixed(1), h: +q.height.toFixed(1) }; };
  const m = document.querySelector('#app-registration');
  return { tooltip: r('#app-registration .tooltip'), password: r('#app-registration .form-control.password'), modalDialog: r('#app-registration .modal-dialog'), modalTransform: m && getComputedStyle(m.querySelector('.modal-dialog') || m).transform, modalOpacity: m && getComputedStyle(m).opacity };
});
const now = await m();
await page.waitForTimeout(1500);
const later = await m();
await page.screenshot({ path: `${process.env.OUTDIR}/${label}-reg-fast.png` });
console.log(JSON.stringify({ label, immediately: now, after1500ms: later }));
await b.close();
