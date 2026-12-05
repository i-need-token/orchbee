import type { DemoTarget, DemoWorkbenchRuntime } from '../workbench-client';
import { demoTargetElement, type DemoTargetScope } from './demo-targets';

type DemoFilesView = DemoWorkbenchRuntime['story']['view']['files'];

/** How long the File Bar may take to show what a restore asks of it, and how often to look. */
const PATIENCE_MILLISECONDS = 3_000;
const POLL_MILLISECONDS = 50;

/**
 * Leaves the File Bar of a Workbench just opened on a story's step as the tour's clicks left it:
 * open or closed, on the view the tour chose, with the diff it opened. The File Bar keeps what it
 * shows in the Workbench alone, so a Session played ahead cannot record it. It gives up once
 * `stale` says the page moved on.
 */
export async function restoreDemoFiles(
	scope: DemoTargetScope,
	files: DemoFilesView,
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
