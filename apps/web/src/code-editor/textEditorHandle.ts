import { changeIndentation } from './changeIndentation';
import { changeLanguageMode } from './text-editor-languages';
import { changeLineEnding } from './changeLineEnding';
import { followTextEditorStatus } from './followTextEditorStatus';
import type { CodeEditorTextHandle } from './code-editor-text-handle';
import type { editor, languages } from './monaco-entry';
import { startGoToLine } from './startGoToLine';
import { textEditorSearchSeed } from './textEditorSearchSeed';

/** What a text editor's handle needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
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
	const { status, subscribeStatus } = followTextEditorStatus(instance, runtime.languages);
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
		showInCorner: (node) => {
			const preference = runtime.editor.OverlayWidgetPositionPreference.BOTTOM_RIGHT_CORNER;
			const widget: editor.IOverlayWidget = {
				getDomNode: () => node,
				getId: () => 'orchbee.corner',
				getPosition: () => ({ preference }),
			};
			instance.addOverlayWidget(widget);
			return () => instance.removeOverlayWidget(widget);
		},
		status,
		subscribeStatus,
		supportedActions: () =>
			instance.getSupportedActions().map(({ alias, id, label }) => ({ alias, id, label })),
		supports: (id) => instance.getAction(id)?.isSupported() === true,
		writable: () => instance.getRawOptions().readOnly !== true,
	};
}
