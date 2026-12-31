import { expect, test, type Page } from '@playwright/test';
import { canvasCentre, expectNoAxeViolations, open, params } from './helpers';

/** The debug stats window. */
function statsWindow(page: Page) {
  return page.getByRole('region', { name: 'Debug stats' });
}

/** Moves the pointer over the bike so a hover pick draws a frame. */
async function drawAFrame(page: Page): Promise<void> {
  const { x, y } = await canvasCentre(page);
  await page.mouse.move(x - 20, y);
  await page.mouse.move(x, y);
}

test.describe('debug stats window', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('opens from the toolbar, fills in every group, writes debug=1 and passes axe', async ({ page }) => {
    await open(page);
    const toggle = page.getByRole('button', { name: 'Stats', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const win = statsWindow(page);
    await expect(win).toBeVisible();
    for (const group of ['Frame', 'Renderer', 'Memory', 'Scene', 'Picking', 'Rig', 'Camera']) {
      await expect(win.getByRole('heading', { level: 3, name: group })).toBeVisible();
    }
    await drawAFrame(page);
    await expect(win.getByTestId('stat-files')).toHaveText('54 / 54 (54 assemblies)');
    await expect(win.getByTestId('stat-parts')).toHaveText('9,002 / 9,002');
    await expect(win.getByTestId('stat-draw-calls')).toHaveText(/^[1-9][\d,]*$/);
    await expect(win.getByTestId('stat-triangles')).toHaveText(/^[1-9][\d,]*$/);
    await expect(win.getByTestId('stat-gl-version')).toContainText('WebGL 2');
    await expect(win.getByTestId('stat-max-texture')).toHaveText(/^[1-9][\d,]*$/);
    await expect(win.getByTestId('stat-batches')).toHaveText(/^[1-9]/);
    await expect(win.getByTestId('stat-load-time')).toHaveText(/^\d+\.\d\d s$/);
    await expect(win.getByTestId('stat-slow-1')).toHaveText(/\.glb \d+ ms$/);
    await expect(win.getByTestId('stat-picks')).toHaveText(/^[1-9]/);
    await expect(win.getByTestId('stat-line-slot')).toHaveText(/^4094: \d+ meshes$/);
    await expect(win.getByTestId('stat-tracks')).toHaveText(/^0 \/ [1-9]/);
    await expect(win.getByTestId('stat-cam-fov')).toHaveText(/°$/);
    await expect(win.getByTestId('stat-gpu-buffers')).toHaveText(/MB$/);
    await expect(win.getByRole('img', { name: /Frame time chart/ })).toBeVisible();
    await expect.poll(() => params(page).get('debug')).toBe('1');
    await expectNoAxeViolations(page);

    await win.getByRole('button', { name: 'Close the stats window' }).click();
    await expect(win).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => params(page).get('debug')).toBeNull();
  });

  test('toggles with the backtick and opens from ?debug=1', async ({ page }) => {
    await open(page, '?debug=1');
    await expect(statsWindow(page)).toBeVisible();
    await expect(statsWindow(page).getByTestId('stat-files')).toHaveText('54 / 54 (54 assemblies)');
    await page.keyboard.press('`');
    await expect(statsWindow(page)).toBeHidden();
    await page.keyboard.press('`');
    await expect(statsWindow(page)).toBeVisible();
  });

  test('copies a full snapshot as JSON', async ({ page }) => {
    await open(page, '?debug=1');
    await drawAFrame(page);
    const win = statsWindow(page);
    await expect(win.getByTestId('stat-draw-calls')).toHaveText(/^[1-9]/);
    await win.getByRole('button', { name: 'Copy JSON' }).click();
    await expect(win.getByRole('status')).toHaveText('Copied the snapshot as JSON.');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const snapshot = JSON.parse(text) as Record<string, Record<string, unknown> | null>;
    expect(Object.keys(snapshot)).toEqual(['takenAt', 'model', 'frame', 'renderer', 'memory', 'scene', 'picking', 'rig', 'camera']);
    expect(snapshot['scene']?.['partsTotal']).toBe(9002);
    expect(snapshot['scene']?.['filesDone']).toBe(54);
    expect(snapshot['renderer']?.['drawCalls']).toBeGreaterThan(0);
    expect(snapshot['picking']?.['lineSlot']).toBe(4094);
    expect(Array.isArray(snapshot['frame']?.['series'])).toBe(true);
  });

  test('moves with the keyboard, puts itself back and collapses', async ({ page }) => {
    await open(page, '?debug=1');
    const win = statsWindow(page);
    const before = await win.boundingBox();
    const grip = win.getByRole('button', { name: 'Move the stats window' });
    await grip.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ArrowDown');
    const after = await win.boundingBox();
    expect(Math.round((after?.x ?? 0) - (before?.x ?? 0))).toBe(50);
    expect(Math.round((after?.y ?? 0) - (before?.y ?? 0))).toBe(10);
    await win.getByRole('button', { name: 'Reset window position' }).click();
    const reset = await win.boundingBox();
    expect(Math.round(reset?.x ?? 0)).toBe(Math.round(before?.x ?? -1));

    // Drag by the title.
    const title = win.getByRole('heading', { level: 2, name: 'Debug stats' });
    const box = await title.boundingBox();
    if (!box) throw new Error('no title');
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 110, box.y + box.height / 2 + 40, { steps: 4 });
    await page.mouse.up();
    const dragged = await win.boundingBox();
    expect(Math.round((dragged?.x ?? 0) - (before?.x ?? 0))).toBe(100);

    const collapse = win.getByRole('button', { name: 'Collapse the stats window' });
    await collapse.click();
    await expect(win.getByRole('button', { name: 'Expand the stats window' })).toHaveAttribute('aria-expanded', 'false');
    await expect(win.getByTestId('stat-files')).toBeHidden();
    await expectNoAxeViolations(page);
  });
});
