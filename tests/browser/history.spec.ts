import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('signal history charts each scenario and marks cited signals', async ({ page }) => {
  await page.goto('./');
  const history = page.getByRole('region', { name: 'Signal history' });
  await expect(history).toContainText('8 SAMPLES');
  await expect(history).toContainText('deterministic fixture samples');
  await expect(history.getByRole('img')).toHaveCount(3);
  await expect(history.getByRole('img', { name: 'http-1 (errors) rose from 0 to 8 over 8 samples' })).toBeVisible();
  await expect(history.getByRole('button', { name: 'Take another sample' })).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Incident scenarios' }).getByRole('button', { name: /Work is piling up/ }).click();
  await expect(history.getByRole('img', { name: 'queue-1 (queue) rose from 2 to 18 over 8 samples' })).toBeVisible();
  await expect(history.getByRole('img', { name: 'worker-1 (worker) held at 1 over 8 samples' })).toBeVisible();
  await expect(history.locator('.chart-cited')).toHaveCount(0);

  // Running the report marks the signals its hypotheses cite.
  await page.getByRole('button', { name: /Run investigation/ }).click();
  await expect(history.locator('.signal-chart.cited code')).toHaveText(['queue-1', 'worker-1']);

  // Hovering reads a sample; the table carries every value without hovering.
  const chart = history.locator('.signal-chart', { hasText: 'queue-1' }).locator('svg');
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + 31, box.y + box.height / 2);
  await expect(history.locator('.chart-tip')).toContainText('2');
  await expect(history.locator('.chart-tip')).toContainText('−35 min');
  await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await expect(history.locator('.chart-tip')).toHaveCount(0);

  await history.getByText('Show data table').click();
  const table = history.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(9);
  await expect(table.getByRole('row').last()).toHaveText(/now\s*18\s*1\s*0/);

  await page.evaluate(() => document.fonts.ready);
  const result = await new AxeBuilder({ page }).include('.signal-history').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Reset returns to the deployment lead-up.
  await page.getByRole('button', { name: /Reset workspace/ }).click();
  await expect(history.getByRole('img', { name: /^deploy-1 \(deployment\) rose from 0 to 1/ })).toBeVisible();
});
