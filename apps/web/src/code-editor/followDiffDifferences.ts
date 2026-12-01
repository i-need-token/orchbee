import type { CodeEditorDifferences } from './code-editor-diff-handle';
import type { editor } from './monaco-entry';

/** What a diff editor's sides differ in, as it shows their diff. */
export interface DiffDifferences {
	readonly dispose: () => void;
	/** Null until the diff is computed, and while the editor compares nothing. */
	readonly read: () => CodeEditorDifferences | null;
	/** Calls `listener` whenever `read` answers differently, until the function returned runs. */
	readonly subscribe: (listener: () => void) => () => void;
}

function sameLines(one: editor.ITextModel, other: editor.ITextModel): boolean {
	const count = one.getLineCount();
	if (count !== other.getLineCount()) return false;
	for (let line = 1; line <= count; line += 1) {
		if (one.getLineContent(line) !== other.getLineContent(line)) return false;
	}
	return true;
}

/** Follows what a diff editor's sides differ in, until the follower is disposed of. */
export function followDiffDifferences(instance: editor.IStandaloneDiffEditor): DiffDifferences {
	const differences = (): CodeEditorDifferences | null => {
		const changes = instance.getLineChanges();
		const models = instance.getModel();
		if (changes === null || models === null) return null;
		if (changes.length > 0) return 'changes';
		// A diff that leaves space out finds no change where only space changed.
		return sameLines(models.original, models.modified) ? 'none' : 'whitespace';
	};
	const listeners = new Set<() => void>();
	let current = differences();
	const follow = (): void => {
		const next = differences();
		if (next === current) return;
		current = next;
		for (const listener of listeners) listener();
	};
	const watches = [instance.onDidChangeModel(follow), instance.onDidUpdateDiff(follow)];
	return {
		dispose: () => {
			for (const watch of watches) watch.dispose();
		},
		read: () => current,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}
