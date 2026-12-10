import { test, expect } from '@playwright/test';
import { register, uniqueUsername, waitForClientBoot } from './helpers/session.mjs';
test('skip cancel repro', async ({ page }) => {
  test.setTimeout(300_000);
  const pe = [];
  page.on('pageerror', (e) => pe.push(String(e)));
  await page.goto('/');
  await waitForClientBoot(page);
  await register(page, uniqueUsername('skc92'), 'e2e-duelyst-pw');
  await page.locator('#button_skip').click();
  await page.waitForTimeout(1500);
  const before = pe.length;
  await page.locator('.prompt-modal .btn-group .cancel-dialog, .modal .cancel-dialog').filter({ hasText: /cancel/i }).first().click();
  await page.waitForTimeout(3000);
  console.log('REPRO pageerrors before cancel', before, 'after cancel', JSON.stringify(pe.slice(before)));
});
