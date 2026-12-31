import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Runs axe on the page and expects no violations at WCAG 2.2 AA. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  const violations = results.violations.map(
    (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
  expect(violations).toEqual([]);
}

/** The status strip. */
export function status(page: Page) {
  return page.getByRole('contentinfo');
}

/** Waits until every file of the view on screen has loaded. */
export async function waitForView(page: Page): Promise<void> {
  await expect(status(page)).toContainText('Loaded', { timeout: 120_000 });
  await expect(status(page)).toContainText(/[\d,]+ parts in \d+ systems/);
}

/** Opens the workbench (optionally with a query) and waits for the view. */
export async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await waitForView(page);
}

/** Centre of the 3D canvas in page coordinates. */
export async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
