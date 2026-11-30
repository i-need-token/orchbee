import { expect, test, type Locator, type Page } from '@playwright/test';

const tabs = (page: Page) => page.locator('[data-tab-id]');
const activeTab = (page: Page) => page.locator('[data-tab-id][data-active]');

async function addTabs(page: Page, count: number): Promise<void> {
	const button = page.getByRole('button', { name: 'New tab', exact: true });
	const initialCount = await tabs(page).count();
	for (let index = 0; index < count; index += 1) await button.click();
	await expect(tabs(page)).toHaveCount(initialCount + count);
}

async function expectStyleToMatchToken(
	locator: Locator,
	propertyName: 'background-color' | 'color',
	tokenName: string,
): Promise<void> {
	await expect
		.poll(() =>
			locator.evaluate(
				(element, input) => {
					const probe = document.createElement('span');
					probe.style.setProperty(input.propertyName, `var(${input.tokenName})`);
					document.body.append(probe);
					const expected = getComputedStyle(probe).getPropertyValue(input.propertyName);
					probe.remove();
					return getComputedStyle(element).getPropertyValue(input.propertyName) === expected;
				},
				{ propertyName, tokenName },
			),
		)
		.toBe(true);
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto('/');
});

test('keeps the horizontal strip and its controls centered in a 36px row', async ({ page }) => {
	const strip = page.locator('[data-ct-root][data-orientation="horizontal"]');
	const track = page.locator('[data-horizontal-track]');
	const item = track.locator('[data-horizontal-item]').first();
	const groupChip = track.locator('[data-group-chip]').first();
	const newTabButton = page.getByRole('button', { name: 'New tab', exact: true });

	const [stripBox, trackBox, itemBox, groupChipBox, newTabButtonBox] = await Promise.all([
		strip.boundingBox(),
		track.boundingBox(),
		item.boundingBox(),
		groupChip.boundingBox(),
		newTabButton.boundingBox(),
	]);
	if (!stripBox || !trackBox || !itemBox || !groupChipBox || !newTabButtonBox) {
		throw new Error('Expected complete horizontal tab-strip geometry.');
	}

	expect(stripBox.height).toBe(36);
	expect(trackBox.height).toBe(36);
	expect(itemBox.height).toBe(36);
	expect(groupChipBox.y - stripBox.y).toBe(8);
	expect(newTabButtonBox.height).toBe(28);
	expect(newTabButtonBox.y - stripBox.y).toBe(4);
});

test('uses product icons and system compact-control presentation', async ({ page }) => {
	const newTabButton = page.getByRole('button', { name: 'New tab', exact: true });
	const newTabTarget = newTabButton.locator('[data-tab-strip-control-target]');
	const closeButton = activeTab(page).getByRole('button', { name: 'Close', exact: true });
	const closeTarget = closeButton.locator('[data-tab-close-target]');

	await expect(newTabTarget).toHaveCSS('width', '28px');
	await expect(newTabTarget).toHaveCSS('height', '28px');
	await expect(newTabTarget).toHaveCSS('border-radius', '6px');
	await expect(newTabTarget.locator('[data-icon="add"]')).toHaveCSS('font-size', '14px');
	await expect(closeTarget).toHaveCSS('width', '24px');
	await expect(closeTarget).toHaveCSS('height', '24px');
	await expect(closeTarget).toHaveCSS('border-radius', '6px');
	await expect(closeTarget.locator('[data-icon="close"]')).toHaveCSS('font-size', '14px');
	await expectStyleToMatchToken(newTabTarget, 'color', '--ob-sys-color-icon-secondary');
	await expectStyleToMatchToken(closeTarget, 'color', '--ob-sys-color-icon-secondary');

	await newTabButton.hover();
	await expectStyleToMatchToken(newTabTarget, 'color', '--ob-sys-color-icon-hover');
	await expectStyleToMatchToken(newTabTarget, 'background-color', '--ob-sys-color-surface-hovered');
	const closeBackground = await closeTarget.evaluate(
		(target) => getComputedStyle(target).backgroundColor,
	);
	await closeButton.hover();
	await expectStyleToMatchToken(closeTarget, 'color', '--ob-sys-color-icon-hover');
	await expect(closeTarget).not.toHaveCSS('background-color', closeBackground);
});

test('renders one shared separator between adjacent inactive tabs', async ({ page }) => {
	const trailing = page.locator('[data-tab-id="issue"] [data-tab-separator="trailing"]');
	const leading = page.locator('[data-tab-id="new-tab"] [data-tab-separator="leading"]');

	await expect(trailing).toHaveCSS('opacity', '1');
	await expect(leading).toHaveCSS('opacity', '0');
});

test('caps ordinary horizontal tabs at 200 pixels', async ({ page }) => {
	await page.setViewportSize({ width: 2400, height: 800 });

	await expect(page.locator('[data-tab-id="issue"]')).toHaveCSS('width', '200px');
	await expect(page.locator('[data-tab-id="new-tab"]')).toHaveCSS('width', '200px');
});

test('keeps an active group underline out of the adjacent collection', async ({ page }) => {
	const underlineBox = await page.locator('[data-group-underline-id="research"]').boundingBox();
	const adjacentGroupBox = await page.locator('[data-group-id="build"]').boundingBox();
	if (!underlineBox || !adjacentGroupBox) {
		throw new Error('Expected the group underline and adjacent group to have bounds.');
	}

	expect(underlineBox.x + underlineBox.width).toBeLessThanOrEqual(adjacentGroupBox.x);
});

test('keeps Close at the trailing edge until it must share the status slot', async ({ page }) => {
	const active = page.locator('[data-tab-id="tabs-source"]');
	const status = active.locator('[data-tab-status-mark]');
	const unread = active.locator('[data-tab-unread]');
	const title = active.locator('[data-tab-title]');
	const close = active.locator('[data-tab-close-target]');
	const hitTarget = active.locator('[data-tab-hit-target]');
	const statusToClose = async () => {
		const [statusBox, closeBox] = await Promise.all([status.boundingBox(), close.boundingBox()]);
		return statusBox && closeBox ? closeBox.x - (statusBox.x + statusBox.width) : 0;
	};

	await expect(title).toBeVisible();
	await expect.poll(statusToClose).toBeGreaterThan(0);
	const [wideStatus, wideTitle, wideClose] = await Promise.all([
		status.boundingBox(),
		title.boundingBox(),
		close.boundingBox(),
	]);
	if (!wideStatus || !wideTitle || !wideClose) throw new Error('Expected bounds for the wide tab.');
	expect(wideStatus.x + wideStatus.width).toBeLessThan(wideTitle.x);
	expect(wideTitle.x + wideTitle.width).toBeLessThan(wideClose.x);

	await addTabs(page, 5);
	await hitTarget.click({ position: { x: 4, y: 4 } });
	await page.getByRole('button', { name: 'Horizontal' }).focus();
	await page.mouse.move(30, 250);
	await expect(active).toHaveAttribute('data-active', 'true');
	await expect(active).not.toHaveAttribute('data-hovered', 'true');
	await expect(status).toBeVisible();
	await expect(close).toBeVisible();
	await expect.poll(statusToClose).toBeGreaterThan(0);

	await hitTarget.hover({ position: { x: 4, y: 4 } });
	await expect.poll(statusToClose).toBeGreaterThan(0);

	await page.mouse.move(30, 250);
	await page.setViewportSize({ width: 920, height: 800 });
	await expect(close).toBeHidden();
	await expect(status).toBeVisible();
	const [statusBeforeHover, unreadBeforeHover] = await Promise.all([
		status.boundingBox(),
		unread.boundingBox(),
	]);

	await hitTarget.hover({ position: { x: 4, y: 4 } });
	await expect(close).toBeVisible();
	await expect(status).toBeHidden();
	const [closeOnHover, unreadOnHover] = await Promise.all([
		close.boundingBox(),
		unread.boundingBox(),
	]);
	if (!statusBeforeHover || !unreadBeforeHover || !closeOnHover || !unreadOnHover) {
		throw new Error('Expected bounds for the compact tab controls.');
	}
	expect(closeOnHover.x + closeOnHover.width / 2).toBeCloseTo(
		statusBeforeHover.x + statusBeforeHover.width / 2,
	);
	expect(unreadOnHover.x).toBeCloseTo(unreadBeforeHover.x);

	await page.mouse.move(30, 250);
	await expect(close).toBeHidden();
	await expect(status).toBeVisible();
	await active.focus();
	await expect(close).toBeVisible();
	await expect(status).toBeHidden();
});

for (const width of [1280, 820]) {
	test(`continues closing the first hosted tab at the same pointer position at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/?hostedClose');
		const first = tabs(page).first();
		const close = first.locator('[data-tab-close-target]');
		await first.locator('[data-tab-hit-target]').hover({ position: { x: 4, y: 4 } });
		await expect(close).toBeVisible();
		const initial = await close.boundingBox();
		if (!initial) throw new Error('Expected a close target for the first tab.');
		const point = { x: initial.x + initial.width / 2, y: initial.y + initial.height / 2 };
		for (let sequence = 2; sequence <= 4; sequence += 1) {
			await page.mouse.click(point.x, point.y);
			await expect(first).toHaveAttribute('data-tab-id', `hosted-${sequence}`);
			await expect(first).toHaveAttribute('data-active', 'true');
			await expect(close).toBeVisible();
			await expect
				.poll(async () => Math.abs(((await close.boundingBox())?.x ?? 0) - initial.x))
				.toBeLessThanOrEqual(1);
		}

		await page.mouse.move(point.x, point.y + 160);
		await expect(page.getByRole('tablist', { name: 'Tabs' })).not.toHaveAttribute(
			'data-tab-closing-mode',
		);
	});
}

test('hides shared separators at the declutter count', async ({ page }) => {
	await addTabs(page, 11);
	expect(
		await page
			.locator('[data-tab-separator]')
			.evaluateAll((elements) =>
				elements.some(
					(element) =>
						(element as HTMLElement).style.getPropertyValue(
							'--ob-comp-tab-strip-runtime-opacity',
						) === '1',
				),
			),
	).toBe(true);

	await addTabs(page, 1);
	expect(
		await page
			.locator('[data-tab-separator]')
			.evaluateAll((elements) =>
				elements.every(
					(element) =>
						(element as HTMLElement).style.getPropertyValue(
							'--ob-comp-tab-strip-runtime-opacity',
						) === '0',
				),
			),
	).toBe(true);
});
