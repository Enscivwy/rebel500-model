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

/** Waits until every assembly file has loaded. */
export async function waitForModel(page: Page): Promise<void> {
  await expect(status(page)).toContainText('Loaded', { timeout: 120_000 });
  await expect(status(page)).toContainText(/[\d,]+ of [\d,]+ parts shown in \d+ assemblies/);
}

/** Opens the workbench (optionally with a query) and waits for the model. */
export async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await waitForModel(page);
}

/** The current URL's query parameters. */
export function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

/** Centre of the 3D canvas in page coordinates. */
export async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Searches the parts tree and selects the first matching part with Enter. */
export async function selectBySearch(page: Page, query: string): Promise<void> {
  await page.getByLabel('Search parts').fill(query);
  await page.getByLabel('Search parts').press('ArrowDown');
  const tree = page.getByRole('tree', { name: 'Parts' });
  await tree.press('ArrowDown');
  await tree.press('Enter');
}
