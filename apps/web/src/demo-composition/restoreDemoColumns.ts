import type { DemoTarget, DemoWorkbenchRuntime } from '../workbench-client';
import { demoTargetElement, type DemoTargetScope } from './demo-targets';

type DemoColumnsView = Pick<DemoWorkbenchRuntime['story']['view'], 'files' | 'sidebarShown'>;

/** How long the File Bar may take to show what a restore asks of it, and how often to look. */
const PATIENCE_MILLISECONDS = 3_000;
const POLL_MILLISECONDS = 50;
/** The frames a hidden Sidebar takes to leave the File Bar the room it measures for docking. */
const SIDEBAR_FRAMES = 3;

/**
 * Leaves the Sidebar and the File Bar of a Workbench just opened on a story's step as the tour's
 * clicks left them: the Sidebar hidden where the tour hid it, which a fresh Workbench docks, and
 * the File Bar open or closed, on the view the tour chose, with the diff it opened. The Workbench
 * keeps what they show alone, so a Session played ahead cannot record it. What the restore opens
 * shows as it ends, since a window standing still at a step's end pauses every entrance. It gives
 * up once `stale` says the page moved on.
 */
export async function restoreDemoColumns(
	scope: DemoTargetScope,
	columns: DemoColumnsView,
	view: Window,
	stale: () => boolean,
): Promise<void> {
	await restoreColumns(scope, columns, view, stale);
	if (scope.window !== null && !stale()) finishAnimations(scope.window);
}

async function restoreColumns(
	scope: DemoTargetScope,
	{ files, sidebarShown }: DemoColumnsView,
	view: Window,
	stale: () => boolean,
): Promise<void> {
	const find = (target: DemoTarget): HTMLElement | null => demoTargetElement(scope, target);
	const poll = async (target: DemoTarget): Promise<HTMLElement | null> => {
		const deadline = view.performance.now() + PATIENCE_MILLISECONDS;
		for (;;) {
			if (stale()) return null;
			const element = find(target);
			if (element !== null || view.performance.now() > deadline) return element;
			await new Promise<void>((resolve) => {
				view.setTimeout(resolve, POLL_MILLISECONDS);
			});
		}
	};
	if (!sidebarShown) {
		const sidebar = await poll({ kind: 'sidebar-toggle' });
		if (sidebar === null) return;
		if (sidebar.getAttribute('aria-pressed') === 'true') {
			sidebar.click();
			// The File Bar docks only once it has measured the room the Sidebar leaves.
			for (let frame = 0; frame < SIDEBAR_FRAMES; frame += 1) {
				await new Promise<void>((resolve) => {
					view.requestAnimationFrame(() => resolve());
				});
			}
		}
	}
	if (files.diff === null) find({ kind: 'file-overlay-close' })?.click();
	const toggle = await poll({ kind: 'file-bar-toggle' });
	if (toggle === null) return;
	if ((toggle.getAttribute('aria-pressed') === 'true') !== files.open) toggle.click();
	if (!files.open) return;
	if (files.view !== null) {
		const choice = await poll({ kind: 'file-bar-view', view: files.view });
		if (choice !== null && choice.getAttribute('aria-selected') !== 'true') choice.click();
	}
	if (files.diff === null) return;
	const row = await poll({ kind: 'scm-file', path: files.diff });
	row?.click();
	await poll({ kind: 'diff' });
}

/** Ends at once every animation under `root` that has an end; one that repeats forever keeps on. */
function finishAnimations(root: HTMLElement): void {
	for (const animation of root.getAnimations({ subtree: true })) {
		const end = animation.effect?.getComputedTiming().endTime;
		if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
	}
}
