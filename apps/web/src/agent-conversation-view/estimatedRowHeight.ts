import type { ConversationText } from '../agent-conversation-model';
import { CONVERSATION_LIMITS } from './conversation-display-policy';
import type { ConversationRow } from './conversation-rows';

/** A line of body text, of a step row, and of code, in CSS pixels. */
const BODY_LINE = 20;
const ROW_LINE = 28;
const CODE_LINE = 18;
/** The average advance of a character of body text; CJK is wider and code narrower. */
const CHARACTER = 7.5;
/** The widest the column gets, and the room beside it, in CSS pixels. */
const COLUMN = 760;
const GUTTER = 32;
/** How far the estimate reads into a text; past it, the length alone stands for the rest. */
const SCANNED = 32_768;

/** How many lines a text wraps to at `perLine` characters a line, counting at most `limit`. */
function lineCount(text: string, perLine: number, limit: number): number {
	let lines = 0;
	let start = 0;
	const end = Math.min(text.length, SCANNED);
	while (start <= end && lines < limit) {
		const found = text.indexOf('\n', start);
		const stop = found < 0 || found > end ? end : found;
		lines += Math.max(1, Math.ceil((stop - start) / perLine));
		if (found < 0 || found > end) break;
		start = found + 1;
	}
	if (text.length > SCANNED) lines += Math.ceil((text.length - SCANNED) / perLine);
	return Math.min(lines, limit);
}

function shownText(text: ConversationText): string {
	return text.kind === 'inline' ? text.text : text.preview;
}

/**
 * A row's height before it is drawn, close enough that the scrollbar stands for the conversation and
 * a jump lands near its row; the row's measured height replaces it once drawn.
 */
export function estimatedRowHeight(row: ConversationRow, width: number): number {
	const column = Math.max(200, Math.min(COLUMN, width - GUTTER));
	const perLine = Math.max(16, Math.floor(column / CHARACTER));
	switch (row.kind) {
		case 'placeholder':
			return row.height;
		case 'divider':
			return 44;
		case 'trigger':
		case 'unrecognized':
			return ROW_LINE + 4;
		case 'fold':
			return ROW_LINE + 8;
		case 'group':
			return ROW_LINE;
		case 'notice':
			return row.open ? ROW_LINE + CODE_LINE * CONVERSATION_LIMITS.messageLines : ROW_LINE;
		case 'error':
			return 72;
		case 'step':
			return row.open ? ROW_LINE + CODE_LINE * (CONVERSATION_LIMITS.outputLines + 4) : ROW_LINE;
		case 'changes': {
			const shown = row.open
				? row.files.length
				: Math.min(row.files.length, CONVERSATION_LIMITS.changedFiles);
			const more = row.files.length > CONVERSATION_LIMITS.changedFiles ? ROW_LINE : 0;
			let opened = 0;
			for (const part of row.parts) if (part.startsWith('f')) opened += 1;
			return (
				40 +
				(row.base === null ? 0 : BODY_LINE) +
				ROW_LINE * shown +
				more +
				CODE_LINE * CONVERSATION_LIMITS.diffLines * opened
			);
		}
		case 'message': {
			const text = shownText(row.message.text);
			const lines = lineCount(text, Math.floor(perLine * 0.8), CONVERSATION_LIMITS.messageLines);
			return BODY_LINE * lines + 40;
		}
		case 'text': {
			const text = row.message.text;
			if (text.kind === 'deferred') return BODY_LINE * Math.ceil(text.length / perLine) + 16;
			const shown =
				row.piece === null ? text.text : text.text.slice(row.piece.start, row.piece.end);
			return BODY_LINE * lineCount(shown, perLine, Number.POSITIVE_INFINITY) + 16;
		}
	}
}
