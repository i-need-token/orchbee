import type { CodeEditorTextHandle, CodeEditorTextStatus } from './code-editor-text-handle';
import type { editor, languages } from './monaco-entry';
import { statusbarColumn } from './text-editor-columns';
import { languageName } from './text-editor-languages';

type TextEditorStatus = Pick<CodeEditorTextHandle, 'status' | 'subscribeStatus'>;

/** What the status needs of Monaco, from what `loadCodeEditor` resolves to. */
interface TextEditorStatusRuntime {
	readonly editor: Pick<typeof editor, 'EditorOption'>;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
}

/**
 * VS Code's status bar reading of one editor. It follows the editor's events only while something
 * listens, so an editor nobody reads costs nothing, and it hands out the same status until a part of
 * it changes.
 */
export function followTextEditorStatus(
	instance: editor.IStandaloneCodeEditor,
	{ editor: { EditorOption }, languages: declared }: TextEditorStatusRuntime,
): TextEditorStatus {
	const listeners = new Set<() => void>();
	let events: readonly { dispose(): void }[] = [];
	let shown: CodeEditorTextStatus | null = null;
	// Whether `shown` still holds: only while the events say when it stops holding.
	let current = false;
	const changed = (): void => {
		current = false;
		for (const listener of listeners) listener();
	};
	const read = (): CodeEditorTextStatus | null => {
		const model = instance.getModel();
		if (model === null) return null;
		const selections = instance.getSelections() ?? [];
		let charactersSelected = 0;
		for (const selection of selections) {
			charactersSelected += model.getCharacterCountInRange(selection);
		}
		const { indentSize, insertSpaces, tabSize } = model.getOptions();
		const { isDominatedByLongLines, isWordWrapMinified, wrappingColumn } = instance.getOption(
			EditorOption.wrappingInfo,
		);
		const longLines = isWordWrapMinified ? 'wrapped' : 'unwrapped';
		// The text tells of a change before the cursor has moved off the lines it took away.
		const held = instance.getPosition();
		const position = held === null ? null : model.validatePosition(held);
		const line = position?.lineNumber ?? 1;
		return {
			charactersSelected,
			column:
				position === null
					? 1
					: statusbarColumn(model.getLineContent(line), position.column, tabSize),
			columnSelection: instance.getOption(EditorOption.columnSelection),
			indentSize,
			insertSpaces,
			languageId: model.getLanguageId(),
			languageName: languageName(declared.getLanguages(), model.getLanguageId()),
			line,
			lineEnding: model.getEOL() === '\r\n' ? 'crlf' : 'lf',
			longLines: isDominatedByLongLines ? longLines : null,
			selections: selections.length,
			tabMovesFocus: instance.getOption(EditorOption.tabFocusMode),
			tabSize,
			wraps: wrappingColumn !== -1,
		};
	};
	return {
		status: () => {
			if (current) return shown;
			const next = read();
			if (next === null || shown === null || !sameStatus(next, shown)) shown = next;
			current = listeners.size > 0;
			return shown;
		},
		subscribeStatus: (listener) => {
			if (listeners.size === 0) {
				events = [
					instance.onDidChangeModel(changed),
					instance.onDidChangeModelContent(changed),
					instance.onDidChangeModelLanguage(changed),
					instance.onDidChangeModelOptions(changed),
					instance.onDidChangeCursorSelection(changed),
					instance.onDidChangeConfiguration(changed),
				];
			}
			listeners.add(listener);
			return () => {
				if (!listeners.delete(listener) || listeners.size > 0) return;
				for (const event of events) event.dispose();
				events = [];
				current = false;
			};
		},
	};
}

function sameStatus(left: CodeEditorTextStatus, right: CodeEditorTextStatus): boolean {
	return (
		left.charactersSelected === right.charactersSelected &&
		left.column === right.column &&
		left.columnSelection === right.columnSelection &&
		left.indentSize === right.indentSize &&
		left.insertSpaces === right.insertSpaces &&
		left.languageId === right.languageId &&
		left.languageName === right.languageName &&
		left.line === right.line &&
		left.lineEnding === right.lineEnding &&
		left.longLines === right.longLines &&
		left.selections === right.selections &&
		left.tabMovesFocus === right.tabMovesFocus &&
		left.tabSize === right.tabSize &&
		left.wraps === right.wraps
	);
}
