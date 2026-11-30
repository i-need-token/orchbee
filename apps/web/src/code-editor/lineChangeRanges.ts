import type { CodeEditorRangeEdits } from './code-editor-diff-handle';
import {
	revertSelectedRanges,
	stageSelectedRanges,
	unstageSelectedRanges,
	type CodeEditorLineChange,
} from './line-change-edits';
import type { editor } from './monaco-entry';
import { replaceShownText } from './replaceShownText';

/** The changes between two models, as they stand when read. */
export interface LineChangeDiff {
	readonly changes: readonly CodeEditorLineChange[];
	readonly modified: editor.ITextModel;
	readonly original: editor.ITextModel;
}

interface LineChangeRangesOptions {
	/** The editor that shows the modified model and whose selections count. */
	readonly instance: editor.ICodeEditor;
	/** The diff of what the editor shows now, once it is computed; null while there is none. */
	readonly settled: () => Promise<LineChangeDiff | null>;
}

/** A diff's texts and changes, with the selections of the editor that shows the modified text. */
type SelectedRanges = Parameters<typeof stageSelectedRanges>;

/** VS Code Git's range commands on the text an editor shows and the diff that compares it. */
export function lineChangeRanges({
	instance,
	settled,
}: LineChangeRangesOptions): CodeEditorRangeEdits {
	const selectedRanges = async (): Promise<SelectedRanges | null> => {
		const diff = await settled();
		const selections = instance.getSelections();
		if (diff === null || selections === null || instance.getModel() !== diff.modified) return null;
		const { changes, modified, original } = diff;
		return [{ changes, modified: modified.getValue(), original: original.getValue() }, selections];
	};
	return {
		revert: async () => {
			const ranges = await selectedRanges();
			if (ranges === null) return 'unavailable';
			const text = revertSelectedRanges(...ranges);
			if (text === null) return 'untouched';
			return replaceShownText(instance, text) ? 'reverted' : 'unavailable';
		},
		stage: async () => {
			const ranges = await selectedRanges();
			if (ranges === null) return { kind: 'unavailable' };
			const text = stageSelectedRanges(...ranges);
			return text === null ? { kind: 'untouched' } : { kind: 'text', text };
		},
		unstage: async () => {
			const ranges = await selectedRanges();
			if (ranges === null) return { kind: 'unavailable' };
			const text = unstageSelectedRanges(...ranges);
			return text === null ? { kind: 'untouched' } : { kind: 'text', text };
		},
	};
}
