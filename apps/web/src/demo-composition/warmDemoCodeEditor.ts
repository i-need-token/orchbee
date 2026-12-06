import type { OrchbeeLocale } from '@orchbee/i18n';

import { loadCodeEditor } from '../code-editor';

/** How long the tour stands still before the code editor starts, as a visitor reads the step. */
const STILL_MILLISECONDS = 1_000;
/** The room the dropped editors lay out in, which nothing shows. */
const DIMENSION = { height: 400, width: 1_000 } as const;
/** Two versions of a little Rust, which the dropped diff compares and colors as the story's will. */
const ORIGINAL = 'pub fn align(size: usize) -> usize {\n    size\n}\n';
const MODIFIED =
	'pub fn align(size: usize, to: usize) -> usize {\n    (size + to - 1) & !(to - 1)\n}\n';
/** The longest the dropped diff waits for its comparison. */
const DIFF_WAIT_MILLISECONDS = 2_000;

/**
 * Resolves in the page's next idle period, or in its next turn where it has none, as in Safari, and
 * tells whether to go on.
 */
function idle(view: Window, signal: AbortSignal): Promise<boolean> {
	return new Promise((resolve) => {
		const go = (): void => resolve(!signal.aborted);
		if (typeof view.requestIdleCallback === 'function') view.requestIdleCallback(go);
		else view.setTimeout(go, 0);
	});
}

/** Resolves once the tour has stood still a while and the page is idle, and tells whether to go on. */
async function still(view: Window, signal: AbortSignal): Promise<boolean> {
	await new Promise((resolve) => {
		view.setTimeout(resolve, STILL_MILLISECONDS);
	});
	return !signal.aborted && idle(view, signal);
}

/**
 * Starts the code editor while the tour stands still, so the step that opens a diff does not pay
 * for Monaco's first start in the middle of its motion: the editor loads, then an editor and a diff
 * editor that nothing shows are created and dropped. Each part waits for an idle period of its own,
 * and none starts once `signal` aborts, as the tour moves on. Resolves whether every part ran; a
 * part that fails leaves the step to load the editor itself, as it would without this.
 */
export async function warmDemoCodeEditor(
	view: Window,
	locale: OrchbeeLocale,
	signal: AbortSignal,
): Promise<boolean> {
	if (!(await still(view, signal))) return false;
	const runtime = await loadCodeEditor(locale);
	if (!(await idle(view, signal))) return false;
	const host = view.document.createElement('div');
	runtime.editor
		.create(host, {
			automaticLayout: false,
			dimension: DIMENSION,
			language: 'rust',
			value: ORIGINAL,
		})
		.dispose();
	if (!(await idle(view, signal))) return false;
	const original = runtime.editor.createModel(ORIGINAL, 'rust');
	const modified = runtime.editor.createModel(MODIFIED, 'rust');
	const diff = runtime.editor.createDiffEditor(host, {
		automaticLayout: false,
		dimension: DIMENSION,
		readOnly: true,
	});
	try {
		diff.setModel({ modified, original });
		await new Promise<void>((resolve) => {
			const timeout = view.setTimeout(resolve, DIFF_WAIT_MILLISECONDS);
			diff.onDidUpdateDiff(() => {
				view.clearTimeout(timeout);
				resolve();
			});
		});
	} finally {
		diff.dispose();
		original.dispose();
		modified.dispose();
	}
	return true;
}
