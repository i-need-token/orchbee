import type { CodeEditorSearchSeed } from '../../code-editor-text-handle';
import type { editor } from '../../monaco-entry';

/** Monaco's find controller, as VS Code's Search reads it. */
interface FindController extends editor.IEditorContribution {
	getState(): {
		readonly isRegex: boolean;
		readonly matchCase: boolean;
		readonly searchString: string;
		readonly wholeWord: boolean;
	};
	isFindInputFocused(): boolean;
}

/** Monaco's identity for its find controller. */
const FIND_CONTROLLER_ID = 'editor.contrib.findController';

/**
 * VS Code's seed for Find in Files from a text editor, `updateTextFromFindWidgetOrSelection` at its
 * default settings. While the find box has the keys, its text and options once its text is
 * selected, and nothing otherwise; else the selection's text from its start to its end, its lines
 * joined by a line feed, and nothing for an empty selection.
 */
export function textEditorSearchSeed(instance: editor.ICodeEditor): CodeEditorSearchSeed | null {
	if (!instance.hasTextFocus()) {
		const controller = instance.getContribution<FindController>(FIND_CONTROLLER_ID);
		if (controller?.isFindInputFocused() === true) {
			const selected =
				instance.getContainerDomNode().ownerDocument.getSelection()?.toString() ?? '';
			const state = controller.getState();
			if (selected === '' || state.searchString === '') return null;
			return {
				caseSensitive: state.matchCase,
				kind: 'find',
				regex: state.isRegex,
				text: state.searchString,
				wholeWord: state.wholeWord,
			};
		}
	}
	const model = instance.getModel();
	const range = instance.getSelection();
	if (model === null || range === null || range.isEmpty()) return null;
	const lines: string[] = [];
	for (let line = range.startLineNumber; line <= range.endLineNumber; line += 1) {
		let content = model.getLineContent(line);
		if (line === range.endLineNumber) content = content.slice(0, range.endColumn - 1);
		if (line === range.startLineNumber) content = content.slice(range.startColumn - 1);
		lines.push(content);
	}
	return { kind: 'selection', text: lines.join('\n') };
}
