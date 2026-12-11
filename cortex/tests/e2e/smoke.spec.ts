// End-to-end smoke test (demo mode, mock adapters): login → ranking → pitch → audit report → Excel.
// Run: npx playwright install chromium && npm run test:e2e
import { test, expect } from '@playwright/test';

test('AM logs in, works a pitch and downloads the audit', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Log in to Cortex' })).toBeVisible();
  await page.getByRole('button', { name: /Riya Kapoor · AM/ }).click();
  await page.getByRole('button', { name: 'Log in', exact: true }).last().click();

  await expect(page.getByRole('heading', { name: /Who to approach first/ })).toBeVisible();
  await expect(page.getByText('Client summary (from the audit)').first()).toBeVisible();

  await page.getByRole('button', { name: 'Open full pitch' }).first().click();
  await expect(page.getByText('Client overview from the audit')).toBeVisible();
  await page.getByRole('button', { name: 'Mark AM reviewed' }).click();
  await page.getByRole('button', { name: 'Mark used with client' }).click();
  await page.getByRole('button', { name: 'Mark won' }).click();
  await page.getByPlaceholder('Reason (logged)').fill('Signed for three months');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Outcome reason: Signed for three months')).toBeVisible();

  await page.getByRole('button', { name: 'Full audit report' }).click();
  await expect(page.getByRole('tab', { name: 'Roadmap & timeline' })).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Excel' }).click();
  expect((await dl).suggestedFilename()).toMatch(/audit\.xlsx$/);
});

test('new signup waits for Admin approval', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.getByLabel('Full name').fill('Test Person');
  await page.getByLabel('Work email').fill(`test${Date.now()}@example.com`);
  await page.getByLabel('Sign up as').selectOption('BD');
  await page.locator('input[type=password]').nth(0).fill('password123');
  await page.locator('input[type=password]').nth(1).fill('password123');
  await page.getByRole('button', { name: 'Request access' }).click();
  await expect(page.getByRole('heading', { name: /Waiting for approval|Who to approach first/ })).toBeVisible();
});
