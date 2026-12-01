import { changeIndentation } from './changeIndentation';
import { changeLanguageMode } from './text-editor-languages';
import { changeLineEnding } from './changeLineEnding';
import { followTextEditorStatus } from './followTextEditorStatus';
import type { CodeEditorTextHandle } from './code-editor-text-handle';
import type { editor, languages } from './monaco-entry';
import { showInEditorCorner } from './showInEditorCorner';
import { startGoToLine } from './startGoToLine';
import { textEditorSearchSeed } from './textEditorSearchSeed';
import { toggleWordWrap } from './word-wrap';

/** What a text editor's handle needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'EditorOption'
		| 'EndOfLineSequence'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'setModelLanguage'
	>;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
}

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
		showInCorner: (node) => showInEditorCorner(instance, runtime.editor, 'orchbee.corner', node),
		status,
		subscribeStatus,
		supportedActions: () =>
			instance.getSupportedActions().map(({ alias, id, label }) => ({ alias, id, label })),
		supports: (id) => instance.getAction(id)?.isSupported() === true,
		toggleWordWrap: () => toggleWordWrap(instance),
		writable: () => instance.getRawOptions().readOnly !== true,
	};
}
