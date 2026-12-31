import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, open, status } from './helpers';

test.describe('shell', () => {
  test('opens the fixture bike with every assembly and passes axe', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { name: 'Rebel 500 workbench' })).toBeAttached();
    await expect(page.getByText('Fixture boxes')).toBeVisible();
    await expect(page.getByRole('treeitem', { name: /01 Front wheel/ })).toBeVisible();
    await expect(page.getByText('9,002 parts in 54 assemblies')).toBeVisible();
    await expect(status(page)).toContainText('9,002 of 9,002 parts shown in 54 assemblies');
    await expect(page.locator('canvas')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('lists the shortcuts in a dialog and closes it with Escape', async ({ page }) => {
    await open(page);
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Section plane on or off');
    await expectNoAxeViolations(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('every side tab passes axe', async ({ page }) => {
    await open(page);
    for (const tab of ['Tools', 'Checks', 'Review']) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await expectNoAxeViolations(page);
    }
  });
});
