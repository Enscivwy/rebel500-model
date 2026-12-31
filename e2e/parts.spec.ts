import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, open, params, selectBySearch, status } from './helpers';

test.describe('parts', () => {
  test('finds a part by Honda part number and shows it in the inspector', async ({ page }) => {
    await open(page);
    await page.getByLabel('Search parts').fill('44620K87A00');
    await expect(page.getByText(/part(s)? match/)).toBeVisible();
    await selectBySearch(page, '44620-K87-A00');
    const inspector = page.getByRole('complementary', { name: 'Panel' });
    await expect(inspector.getByRole('heading', { name: 'Axle distance collar' })).toBeVisible();
    await expect(inspector.getByTestId('part-number')).toHaveText('44620-K87-A00');
    await expect(inspector.getByTestId('part-checks')).toContainText('Model-study estimates');
    await expect.poll(() => params(page).get('sel')).toMatch(/^p[0-9a-f]{10}$/);
    await expectNoAxeViolations(page);
  });

  test('hides, isolates, undoes and shows all', async ({ page }) => {
    await open(page);
    await selectBySearch(page, 'Axle dust seal');
    await page.keyboard.press('i');
    await expect(status(page)).toContainText(/(?<![\d,])1 of 9,002 parts shown/);
    await page.keyboard.press('Control+z');
    await expect(status(page)).toContainText('9,002 of 9,002 parts shown');
    await page.getByRole('button', { name: 'Hide 01 Front wheel' }).click();
    await expect(status(page)).toContainText('8,936 of 9,002 parts shown');
    await expect.poll(() => params(page).get('hideasm')).toBe('01-front-wheel');
    await page.keyboard.press('r');
    await expect(status(page)).toContainText('9,002 of 9,002 parts shown');
  });

  test('reopens a shared link with its selection and display mode', async ({ page }) => {
    await open(page);
    await selectBySearch(page, '91252-K35-V01');
    await page.keyboard.press('2');
    await expect.poll(() => params(page).get('mode')).toBe('xray');
    const url = page.url();
    await page.goto('about:blank');
    await page.goto(url);
    await expect(status(page)).toContainText('Loaded', { timeout: 120_000 });
    await expect(page.getByRole('button', { name: 'X-ray' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('complementary', { name: 'Panel' }).getByTestId('part-number')).toHaveText('91252-K35-V01');
  });
});
