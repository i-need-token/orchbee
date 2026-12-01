import type { CodeEditorTextRange } from './code-editor-text-handle';
import type { editor } from './monaco-entry';

/** What the highlights need of Monaco, from what `loadCodeEditor` resolves to. */
export type SearchResultHighlightsRuntime = Pick<
	typeof editor,
	| 'getEditors'
	| 'MinimapPosition'
	| 'onDidCreateEditor'
	| 'OverviewRulerLane'
	| 'TrackedRangeStickiness'
>;

/** The matches a search found in a text, as the text's editors highlight them. */
export interface CodeEditorSearchHighlights {
	/** The one of the matches opened last, which stands out from the others; null for none. */
	readonly current: CodeEditorTextRange | null;
	readonly matches: readonly CodeEditorTextRange[];
	/** Called as the cursor of one of the editors leaves the current match. */
	readonly moved: () => void;
}

interface Highlighted {
	readonly decorations: string[];
	/** Stops watching the editors' cursors. */
	readonly stop: () => void;
}

/** Cursor changes that follow a view state or another editor's edits, which nobody moved there. */
const FOLLOWING_SOURCES: ReadonlySet<string> = new Set(['model', 'modelChange', 'restoreState']);

/** Each model's highlights, which go with the model. */
const highlighted = new WeakMap<editor.ITextModel, Highlighted>();

/** A match as VS Code's search model decorates it. */
function decoration(
	range: CodeEditorTextRange,
	current: boolean,
	runtime: SearchResultHighlightsRuntime,
): editor.IModelDeltaDecoration {
	return {
		options: {
			className: current ? 'currentFindMatch' : 'findMatch',
			inlineClassName: current ? 'currentFindMatchInline' : 'findMatchInline',
			minimap: {
				color: { id: 'minimap.findMatchHighlight' },
				position: runtime.MinimapPosition.Inline,
			},
			overviewRuler: {
				color: { id: 'editorOverviewRuler.findMatchForeground' },
				position: runtime.OverviewRulerLane.Center,
			},
			stickiness: runtime.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
			...(current ? { zIndex: 13 } : {}),
		},
		range,
	};
}

/** Calls `moved` as a cursor in one of the model's editors goes elsewhere than where `current` starts. */
function watchCursors(
	model: editor.ITextModel,
	current: CodeEditorTextRange,
	moved: () => void,
	runtime: SearchResultHighlightsRuntime,
): () => void {
	const watches: { dispose(): void }[] = [];
	const watch = (instance: editor.ICodeEditor): void => {
		watches.push(
			instance.onDidChangeCursorPosition(({ source }) => {
				if (instance.getModel() !== model || FOLLOWING_SOURCES.has(source)) return;
				const selection = instance.getSelection();
				// Opening the match selects it, through Monaco's own API.
				const opened =
					source === 'api' &&
					selection?.startLineNumber === current.startLineNumber &&
					selection.startColumn === current.startColumn;
				if (!opened) moved();
			}),
		);
	};
	for (const instance of runtime.getEditors()) watch(instance);
	watches.push(runtime.onDidCreateEditor(watch));
	return () => {
		for (const each of watches) each.dispose();
	};
}

/**
 * Highlights a search's matches in a model's editors as VS Code's Search view does, in place of those
 * highlighted before; null for none.
 */
export function highlightSearchResults(
	model: editor.ITextModel,
	highlights: CodeEditorSearchHighlights | null,
	runtime: SearchResultHighlightsRuntime,
): void {
	const before = highlighted.get(model);
	before?.stop();
	highlighted.delete(model);
	if (model.isDisposed()) return;
	const decorations = model.deltaDecorations(
		before?.decorations ?? [],
		(highlights?.matches ?? []).map((range) =>
			decoration(range, range === highlights?.current, runtime),
		),
	);
	if (highlights === null) return;
	const { current, moved } = highlights;
	highlighted.set(model, {
		decorations,
		stop: current === null ? () => undefined : watchCursors(model, current, moved, runtime),
	});
}
