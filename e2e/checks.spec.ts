import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, open, params, status } from './helpers';

test.describe('checks', () => {
  test('steps through shared-volume pairs and goes back to the full bike', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Checks' }).click();
    await expect(page.getByText(/Not for repairs/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByTestId('active-pair')).toContainText('Pressed fender.001');
    await expect(page.getByText(/Pair 1 of \d+/)).toBeVisible();
    await expect(status(page)).toContainText('2 of 9,002 parts shown');
    await expect.poll(() => params(page).get('ctx')).toBe('1');
    await expect.poll(() => params(page).get('iso')?.split('.').length).toBe(2);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(/Pair 2 of \d+/)).toBeVisible();
    await page.getByRole('button', { name: 'Full bike' }).click();
    await expect(status(page)).toContainText('9,002 of 9,002 parts shown');
  });

  test('filters pairs by part number and shows the brake, kit and fit tables', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: 'Checks' }).click();
    await page.getByLabel('Filter pairs').fill('77100-K87');
    await expect(page.getByText(/^\d+ pairs$/)).toBeVisible();
    await expect(page.getByTestId('brake-table')).toContainText('355');
    await expect(page.getByTestId('kit-table')).toContainText('Cylinder head gasket');
    await expect(page.getByTestId('fit-table')).toContainText('Main journal');
  });
});
