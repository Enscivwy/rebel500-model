import { expect, test } from '@playwright/test';
import { canvasCentre, open, params } from './helpers';

test.describe('tools', () => {
  test.slow();

  test('section, explode and the rig write their state to the URL', async ({ page }) => {
    await open(page);
    await page.keyboard.press('x');
    await expect(page.getByRole('heading', { name: 'Section' })).toBeVisible();
    await page.getByRole('radio', { name: 'Across' }).click();
    await expect.poll(() => params(page).get('sec')).toMatch(/^x,/);
    await page.getByRole('button', { name: 'Keep the other side' }).click();
    await expect.poll(() => params(page).get('sec')).toMatch(/,f$/);
    await page.keyboard.press('x');
    await expect.poll(() => params(page).get('sec')).toBeNull();

    await page.getByRole('slider', { name: 'Separation of assemblies' }).fill('0.5');
    await expect.poll(() => params(page).get('exp')).toBe('0.5');

    await page.getByRole('tab', { name: 'Tools' }).click();
    await page.getByRole('slider', { name: 'Steering angle' }).fill('20');
    await expect(page.getByTestId('rig-steer')).toHaveText('20.0°');
    await expect.poll(() => params(page).get('steer')).toBe('20');
    await page.getByRole('slider', { name: 'Fork stroke' }).fill('60');
    await expect.poll(() => params(page).get('fork')).toBe('60');
    await page.getByRole('button', { name: 'Back to neutral' }).click();
    await expect.poll(() => params(page).get('steer')).toBeNull();
  });

  test('measures a distance between two surface points', async ({ page }) => {
    await open(page, '?cam=0.715,0.5,-3.4,0.715,0.5,0,30');
    await page.keyboard.press('m');
    const c = await canvasCentre(page);
    await page.mouse.click(c.x - 60, c.y + 40);
    await page.mouse.click(c.x + 60, c.y + 40);
    await expect(page.getByTestId('measurement')).toHaveText(/^[\d,]+\.\d mm$/, { timeout: 60_000 });
  });

  test('picks a part by clicking the view', async ({ page }) => {
    await open(page, '?cam=0.715,0.5,-3.4,0.715,0.5,0,30');
    const c = await canvasCentre(page);
    await page.mouse.click(c.x, c.y + 40);
    await expect(page.getByRole('complementary', { name: 'Panel' }).getByTestId('part-number')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => params(page).get('sel')).toMatch(/^p[0-9a-f]{10}$/);
  });

  test('picks a posed flexible line where its morphs put it, and opens it in the inspector', async ({ page }) => {
    // The fixture's synthetic rig-deform.glb shifts each flexible box by (0, fork mm, 4 × steer deg) mm
    // (tools/make-fixture.mjs). "Front input • hose A" is 48 mm deep, so at steer 30° and fork 80 mm
    // its posed box sits 120 mm to the side of the neutral one: only a morph-aware pick finds it.
    const hose = { id: 'p7f3c9c6586', name: 'Front input • hose A', centre: [1.155, 0.915, 0.132] };
    const posed = [hose.centre[0], hose.centre[1] + 0.08, hose.centre[2] + 0.12];
    const eye = [posed[0] + 0.8, posed[1], posed[2]];
    await open(page, `?iso=${hose.id}&steer=30&fork=80&cam=${[...eye, ...posed].join(',')},30`);
    const c = await canvasCentre(page);
    await expect(async () => {
      await page.mouse.click(c.x, c.y);
      await expect(page.getByRole('heading', { level: 2, name: hose.name })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    await expect.poll(() => params(page).get('sel')).toBe(hose.id);
  });
});
