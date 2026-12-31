import { expect, test } from '@playwright/test';
import { open, params, selectBySearch } from './helpers';

test.describe('review', () => {
  test('saves a bookmark and reopens it', async ({ page }) => {
    await open(page);
    await selectBySearch(page, 'Axle dust seal');
    await page.keyboard.press('3');
    await page.getByRole('tab', { name: 'Review' }).click();
    await page.getByLabel('Title').fill('Dust seal wireframe');
    await page.getByRole('button', { name: 'Bookmark this view' }).click();
    await expect(page.getByTestId('bookmarks')).toContainText('Dust seal wireframe');
    await page.keyboard.press('1');
    await page.keyboard.press('Escape');
    await expect.poll(() => params(page).get('mode')).toBeNull();
    await page.getByRole('button', { name: 'Open Dust seal wireframe' }).click();
    await expect.poll(() => params(page).get('mode')).toBe('wireframe');
    await expect.poll(() => params(page).get('sel')).toMatch(/^p[0-9a-f]{10}$/);
  });

  test('downloads the parts list as CSV', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Review' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /CSV by part number/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('rebel500-part-numbers.csv');
  });
});
