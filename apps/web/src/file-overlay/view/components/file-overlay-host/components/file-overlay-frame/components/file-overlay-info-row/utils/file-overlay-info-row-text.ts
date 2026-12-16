import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type {
	CodeEditorGoToLineTarget,
	CodeEditorTextStatus,
} from '../../../../../../../../../code-editor';
import { FILE_OVERLAY_ENCODINGS } from './file-overlay-encodings';

/** The language that Monaco names in the language its messages loaded in, not the window's. */
const PLAIN_TEXT = 'plaintext';

/** A count as VS Code's status bar writes one: in the locale's digits, never grouped. */
function count(intl: IntlShape, value: number): string {
	return intl.formatNumber(value, { useGrouping: false });
}

/** VS Code's selection item: where the cursor stands, or how many selections there are, and what they cover. */
export function positionText(intl: IntlShape, status: CodeEditorTextStatus): string {
	const { charactersSelected, column, line, selections } = status;
	let kind = charactersSelected > 0 ? 'range' : 'single';
	if (selections > 1) kind = charactersSelected > 0 ? 'selectionsRange' : 'selections';
	return intl.formatMessage(fileOverlayMessages.infoRowPosition, {
		characters: count(intl, charactersSelected),
		column: count(intl, column),
		kind,
		line: count(intl, line),
		selections: count(intl, selections),
	});
}

/**
 * A language's name, as the status bar and the language pick show it: Plain Text in the window's
 * language as it is now, every other language by the name its grammar gives it.
 */
export function languageText(intl: IntlShape, id: string, name: string): string {
	return id === PLAIN_TEXT ? intl.formatMessage(fileOverlayMessages.infoRowPlainText) : name;
}

/** VS Code's indentation item: the spaces an indent inserts, with the tab size where it differs. */
export function indentationText(intl: IntlShape, status: CodeEditorTextStatus): string {
	const { indentSize, insertSpaces, tabSize } = status;
	let kind = 'tabs';
	if (insertSpaces) kind = indentSize === tabSize ? 'spaces' : 'spacesAndTabs';
	return intl.formatMessage(fileOverlayMessages.infoRowIndentation, {
		indent: count(intl, indentSize),
		kind,
		tab: count(intl, tabSize),
	});
}

/** VS Code's encoding item: the short name of the encoding the text was read in. */
export function encodingText(intl: IntlShape, encoding: string, bom: boolean): string {
	if (bom && encoding === 'utf8') return intl.formatMessage(fileOverlayMessages.infoRowUtf8Bom);
	return FILE_OVERLAY_ENCODINGS.get(encoding) ?? encoding;
}

/** The prompt VS Code's Go to Line shows for what the value typed so far names. */
export function goToLinePrompt(intl: IntlShape, target: CodeEditorGoToLineTarget): string {
	const { infoRowGoToLinePrompt } = fileOverlayMessages;
	switch (target.kind) {
		case 'column-prompt':
			return intl.formatMessage(infoRowGoToLinePrompt, {
				columns: count(intl, target.columns),
				kind: 'column',
				line: count(intl, target.line),
			});
		case 'line':
			return intl.formatMessage(infoRowGoToLinePrompt, {
				kind: 'line',
				line: count(intl, target.line),
			});
		case 'line-prompt':
			return intl.formatMessage(infoRowGoToLinePrompt, {
				kind: 'lines',
				lines: count(intl, target.lines),
			});
		case 'offset-prompt':
			return intl.formatMessage(infoRowGoToLinePrompt, {
				characters: count(intl, target.characters),
				kind: 'offset',
			});
		case 'position':
			return intl.formatMessage(infoRowGoToLinePrompt, {
				column: count(intl, target.column),
				kind: 'position',
				line: count(intl, target.line),
			});
	}
}
