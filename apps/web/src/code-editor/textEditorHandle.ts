import { changeIndentation } from './changeIndentation';
import { changeLanguageMode } from './text-editor-languages';
import { changeLineEnding } from './changeLineEnding';
import { followTextEditorStatus } from './followTextEditorStatus';
import type { CodeEditorTextHandle } from './code-editor-text-handle';
import type { editor, languages } from './monaco-entry';
import { showInEditorCorner } from './showInEditorCorner';
import { showInEmptyText } from './showInEmptyText';
import { startGoToLine } from './startGoToLine';
import { textEditorSearchSeed } from './textEditorSearchSeed';
import { toggleWordWrap } from './word-wrap';

/** What a text editor's handle needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'ContentWidgetPositionPreference'
		| 'EditorOption'
		| 'EndOfLineSequence'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'setModelLanguage'
	>;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
}

/** What moves a cursor to a place it goes to, by VS Code's `TextEditorSelectionSource`. */
const NAVIGATION_SOURCES: ReadonlySet<string> = new Set(['code.jump', 'code.navigation']);

/** One editor as its view's owner may use it. */
export function textEditorHandle(
	instance: editor.IStandaloneCodeEditor,
	runtime: TextEditorHandleRuntime,
): CodeEditorTextHandle {
	const { status, subscribeStatus } = followTextEditorStatus(instance, runtime);
	return {
		changeIndentation: () => changeIndentation(instance),
		changeLanguageMode: () => changeLanguageMode(instance, runtime),
		changeLineEnding: (lineEnding) => changeLineEnding(instance, runtime.editor, lineEnding),
		contains: (node) => instance.getContainerDomNode().contains(node),
		focus: () => instance.focus(),
		hasTextFocus: () => instance.hasTextFocus(),
		goToLine: () => startGoToLine(instance, runtime.editor),
		lineChanges: null,
		mergeConflicts: null,
		quickDiff: null,
		run: (id) => instance.trigger('orchbee', id, null),
		searchResults: null,
		searchSeed: () => textEditorSearchSeed(instance),
		selection: () => {
			const selection = instance.getSelection();
			if (selection === null) return null;
			const { endColumn, endLineNumber, startColumn, startLineNumber } = selection;
			return { endColumn, endLineNumber, startColumn, startLineNumber };
		},
		showInCorner: (node) => showInEditorCorner(instance, runtime.editor, 'orchbee.corner', node),
		showInEmptyText: (node) => showInEmptyText(instance, runtime.editor, node),
		status,
		subscribeSelection: (listener) => {
			const watches = [
				instance.onDidChangeCursorPosition(({ source }) =>
					listener(NAVIGATION_SOURCES.has(source) ? 'navigation' : 'other'),
				),
				instance.onDidChangeModelContent(() => listener('edit')),
			];
			return () => {
				for (const watch of watches) watch.dispose();
			};
		},
		subscribeStatus,
		supportedActions: () =>
			instance.getSupportedActions().map(({ alias, id, label }) => ({ alias, id, label })),
		supports: (id) => instance.getAction(id)?.isSupported() === true,
		toggleWordWrap: () => toggleWordWrap(instance),
		writable: () => instance.getRawOptions().readOnly !== true,
	};
}
