import type { DemoTarget, DemoWorkbenchRuntime } from '../workbench-client';
import { demoTargetElement, type DemoTargetScope } from './demo-targets';

type DemoColumnsView = Pick<
	DemoWorkbenchRuntime['story']['view'],
	'files' | 'sidebarShown' | 'subAgentsShown'
>;

/** How a restore clicks, and when it gives up. */
export interface DemoColumnsRestore {
	/** Clicks `element` as the tour's pointer does. */
	readonly click: (element: HTMLElement) => void;
	/** Says that the page moved on. */
	readonly stale: () => boolean;
}

/** How long the Workbench may take to show what a restore asks of it, and how often to look. */
const PATIENCE_MILLISECONDS = 3_000;
const POLL_MILLISECONDS = 50;
/** The frames a hidden Sidebar takes to leave the File Bar the room it measures for docking. */
const SIDEBAR_FRAMES = 3;

/**
 * Leaves the Sidebar and the File Bar of a Workbench just opened on a story's step as the tour's
 * clicks left them: the main Agent rows the tour unfolded unfolded, which a fresh Workbench folds,
 * the Sidebar hidden where the tour hid it, which a fresh Workbench docks, and the File Bar open or
 * closed, on the view the tour chose, with the diff it opened. The Workbench keeps what they show
 * alone, so a Session played ahead cannot record it. What the restore opens shows as it ends, since
 * a window standing still at a step's end pauses every entrance. It gives up once the page moved
 * on.
 */
export async function restoreDemoColumns(
	scope: DemoTargetScope,
	columns: DemoColumnsView,
	view: Window,
	restore: DemoColumnsRestore,
): Promise<void> {
	await restoreColumns(scope, columns, view, restore);
	if (scope.window !== null && !restore.stale()) finishAnimations(scope.window);
}

async function restoreColumns(
	scope: DemoTargetScope,
	{ files, sidebarShown, subAgentsShown }: DemoColumnsView,
	view: Window,
	{ click, stale }: DemoColumnsRestore,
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
	// The rows unfold while the Sidebar shows them, as a fresh Workbench's does.
	for (const presentationId of subAgentsShown) {
		const fold = await poll({ kind: 'sidebar-agent-fold', presentationId });
		if (stale()) return;
		if (fold !== null && fold.getAttribute('aria-expanded') !== 'true') click(fold);
	}
	if (!sidebarShown) {
		const sidebar = await poll({ kind: 'sidebar-toggle' });
		if (sidebar === null) return;
		if (sidebar.getAttribute('aria-pressed') === 'true') {
			click(sidebar);
			// The File Bar docks only once it has measured the room the Sidebar leaves.
			for (let frame = 0; frame < SIDEBAR_FRAMES; frame += 1) {
				await new Promise<void>((resolve) => {
					view.requestAnimationFrame(() => resolve());
				});
			}
		}
	}
	const close = files.diff === null ? find({ kind: 'file-overlay-close' }) : null;
	if (close !== null) click(close);
	const toggle = await poll({ kind: 'file-bar-toggle' });
	if (toggle === null) return;
	if ((toggle.getAttribute('aria-pressed') === 'true') !== files.open) click(toggle);
	if (!files.open) return;
	if (files.view !== null) {
		const choice = await poll({ kind: 'file-bar-view', view: files.view });
		if (choice !== null && choice.getAttribute('aria-selected') !== 'true') click(choice);
	}
	if (files.diff === null) return;
	const row = await poll({ kind: 'scm-file', path: files.diff });
	if (row !== null) click(row);
	await poll({ kind: 'diff' });
}

/** Ends at once every animation under `root` that has an end; one that repeats forever keeps on. */
function finishAnimations(root: HTMLElement): void {
	for (const animation of root.getAnimations({ subtree: true })) {
		const end = animation.effect?.getComputedTiming().endTime;
		if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
	}
}
