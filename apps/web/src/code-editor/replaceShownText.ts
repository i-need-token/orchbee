import { codeEditorTextEdit } from './codeEditorTextEdit';
import type { editor } from './monaco-entry';

const LINE_BREAK = /\r\n|\r|\n/u;

/**
 * Replaces the text an editor shows as one step of its undo stack, keeping unchanged lines in place,
 * and keeps its selections and the lines in sight where they were, as VS Code's Git keeps them when
 * it reverts a change. False where the editor takes no edits.
 */
export function replaceShownText(instance: editor.ICodeEditor, text: string): boolean {
	const model = instance.getModel();
	if (model === null) return false;
	const edit = codeEditorTextEdit(model, text.split(LINE_BREAK));
	if (edit === null) return true;
	const selections = instance.getSelections();
	const scrollTop = instance.getScrollTop();
	instance.pushUndoStop();
	if (!instance.executeEdits('git.revert', [edit])) return false;
	instance.pushUndoStop();
	if (selections !== null) instance.setSelections(selections);
	instance.setScrollTop(scrollTop);
	return true;
}
