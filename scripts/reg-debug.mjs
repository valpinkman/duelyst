import { chromium, devices } from '@playwright/test';
const out = process.argv[2];
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'] });
const p = await b.newPage({ ...devices['Desktop Chrome'] });
p.on('console', m => { if (['error'].includes(m.type())) console.log('CONSOLE', m.type(), m.text().slice(0,400)); });
p.on('pageerror', e => console.log('PAGEERROR', e.message, (e.stack||'').slice(0,800)));
p.on('requestfinished', async r => { const u = r.url(); if (!/\.(png|jpg|mp3|m4a|ogg|plist|json|fnt|glsl|webp|woff2?|ttf|css|js)(\?|$)/.test(u)) { const res = await r.response(); console.log('REQ', r.method(), u.slice(0,150), res && res.status()); } });
p.on('requestfailed', r => console.log('REQFAIL', r.method(), r.url().slice(0,150), r.failure()?.errorText));
try {
  await p.goto('http://localhost:3092/');
  await p.waitForFunction(() => typeof window.SDK !== 'undefined' && window.SDK.GameSession != null, null, { timeout: 120000 });
  console.log('booted');
  await p.waitForTimeout(5000);
  await p.screenshot({ path: out + '-0.png' });
  await p.getByRole('button', { name: /create account/i }).click({ timeout: 60000 });
  const f = p.locator('#app-registration');
  const u = 'pr92d' + Date.now().toString(36);
  await f.getByRole('textbox', { name: 'Username' }).fill(u);
  await f.getByRole('textbox', { name: 'Password', exact: true }).fill('e2e-duelyst-pw');
  await f.getByRole('textbox', { name: 'Confirm Password' }).fill('e2e-duelyst-pw');
  await p.waitForTimeout(1500);
  console.log('clicking submit');
  await f.getByRole('button', { name: /submit/i }).click();
  await p.waitForTimeout(25000);
  console.log('welcome visible', await p.getByText(/welcome to duelyst/i).isVisible());
} catch (e) { console.log('ERR', e.message.split('\n')[0]); }
await p.screenshot({ path: out + '-1.png' });
await b.close();
