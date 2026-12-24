import { terminalLines } from './terminalLines';

/** What a person can't see in a text and no Agent's prompt box takes: any control but a tab and a line break. */
const UNSEEN = /[^\P{Cc}\t\n]/u;

/**
 * A text the person pasted, as they see it: with plain line breaks, which the clipboard of Windows
 * writes otherwise, and without what only a terminal acts on, such as the codes that color a log.
 */
export function plainText(text: string): string {
	const lines = text.replace(/\r\n?/gu, '\n').replace(/\p{Cs}/gu, '');
	return UNSEEN.test(lines) ? terminalLines(lines).join('\n') : lines;
}
