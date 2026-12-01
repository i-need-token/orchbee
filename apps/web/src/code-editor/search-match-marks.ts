import type { CodeEditorTextRange } from './code-editor-text-handle';
import type { editor } from './monaco-entry';

/** What the marks need of Monaco, from what `loadCodeEditor` resolves to. */
export type SearchMatchMarksRuntime = Pick<typeof editor, 'TrackedRangeStickiness'>;

/** Monaco's class for what its own find matched. */
const MATCH_CLASS = 'findMatch';

/** The decorations that mark each model's matches, which go with the model. */
const marks = new WeakMap<editor.ITextModel, string[]>();

/** Marks ranges of a model as a search editor's matches, in place of those marked before. */
export function markSearchMatches(
	model: editor.ITextModel,
	ranges: readonly CodeEditorTextRange[],
	runtime: SearchMatchMarksRuntime,
): void {
	const decorations = ranges.map((range) => ({
		options: {
			className: MATCH_CLASS,
			description: 'search-editor-match',
			stickiness: runtime.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
		},
		range,
	}));
	marks.set(model, model.deltaDecorations(marks.get(model) ?? [], decorations));
}

/** The ranges of a model marked as matches, in the order marked, where its edits have moved them. */
export function markedSearchMatches(model: editor.ITextModel): readonly CodeEditorTextRange[] {
	if (model.isDisposed()) return [];
	return (marks.get(model) ?? []).flatMap((id) => model.getDecorationRange(id) ?? []);
}
