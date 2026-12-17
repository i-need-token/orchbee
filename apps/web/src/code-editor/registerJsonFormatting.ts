import { format, type Edit } from 'jsonc-parser';

import type { languages } from './monaco-entry';

/** The languages that VS Code's JSON extension formats. */
const LANGUAGE_IDS: readonly string[] = ['json', 'jsonc', 'snippets'];

/** Past this many edits, VS Code's JSON extension replaces the whole text in one. */
const MAX_EDITS = 10_000;

/**
 * Gives the editor VS Code's Format Document for JSON, by the formatter that VS Code's own JSON
 * support uses. It changes only the space between a text's tokens, so comments stay, and a text with
 * mistakes keeps every character that is more than space. A last line break stays as one, and a text
 * without one gets none.
 */
export function registerJsonFormatting(
	declared: Pick<typeof languages, 'registerDocumentFormattingEditProvider'>,
): void {
	declared.registerDocumentFormattingEditProvider([...LANGUAGE_IDS], {
		provideDocumentFormattingEdits(model, { insertSpaces, tabSize }) {
			const text = model.getValue();
			const edits = format(text, undefined, {
				eol: model.getEOL(),
				insertFinalNewline: text.endsWith('\n'),
				insertSpaces,
				tabSize,
			});
			if (edits.length > MAX_EDITS) {
				return [{ range: model.getFullModelRange(), text: editedText(text, edits) }];
			}
			return edits.map(({ content, length, offset }) => {
				const start = model.getPositionAt(offset);
				const end = model.getPositionAt(offset + length);
				return {
					range: {
						endColumn: end.column,
						endLineNumber: end.lineNumber,
						startColumn: start.column,
						startLineNumber: start.lineNumber,
					},
					text: content,
				};
			});
		},
	});
}

/** `text` with `edits`, which stand in its order and apart, as the formatter gives them. */
function editedText(text: string, edits: readonly Edit[]): string {
	const parts: string[] = [];
	let end = 0;
	for (const { content, length, offset } of edits) {
		parts.push(text.slice(end, offset), content);
		end = offset + length;
	}
	parts.push(text.slice(end));
	return parts.join('');
}
