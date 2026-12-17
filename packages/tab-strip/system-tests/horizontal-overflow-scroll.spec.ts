import { expect, test, type Page } from '@playwright/test';

const root = (page: Page) => page.locator('[data-ct-root]');
const track = (page: Page) => root(page).locator('[data-horizontal-track]');
const newTabButton = (page: Page) => page.getByRole('button', { name: 'New tab', exact: true });
const firstTab = '[data-tab-id="prompt-1-1"]';
const lastTab = '[data-tab-id="file-30"]';

/** Whether the element shows whole in the row, between the row's start and the New Tab control. */
async function shownWhole(page: Page, selector: string): Promise<boolean> {
	const [trackBox, itemBox, buttonBox] = await Promise.all([
		track(page).boundingBox(),
		root(page).locator(selector).boundingBox(),
		newTabButton(page).boundingBox(),
	]);
	if (!trackBox || !itemBox || !buttonBox) throw new Error('Expected the row to render.');
	return itemBox.x >= trackBox.x - 1 && itemBox.x + itemBox.width <= buttonBox.x + 1;
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 600 });
	await page.goto('/?overflow');
});

test('keeps the active Tab of an overflowing row in view', async ({ page }) => {
	await expect.poll(() => shownWhole(page, lastTab)).toBe(true);
	await expect.poll(() => shownWhole(page, firstTab)).toBe(false);
});

test('reaches every Tab with either wheel axis', async ({ page }) => {
	const box = await track(page).boundingBox();
	if (!box) throw new Error('Expected the row to render.');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.wheel(0, -10_000);
	await expect.poll(() => shownWhole(page, firstTab)).toBe(true);
	await page.mouse.wheel(10_000, 0);
	await expect.poll(() => shownWhole(page, lastTab)).toBe(true);
});

test('brings what the keyboard reaches into view', async ({ page }) => {
	await root(page).locator(lastTab).focus();
	await page.keyboard.press('Home');
	await expect.poll(() => shownWhole(page, ':focus')).toBe(true);
	await expect.poll(() => shownWhole(page, lastTab)).toBe(false);
	await page.keyboard.press('End');
	await expect.poll(() => shownWhole(page, ':focus')).toBe(true);
	await expect.poll(() => shownWhole(page, lastTab)).toBe(true);
});
