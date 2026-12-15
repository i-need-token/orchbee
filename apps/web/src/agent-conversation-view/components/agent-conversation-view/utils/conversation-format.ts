import { agentConversationMessages, type IntlShape } from '@orchbee/i18n';

/** How long something took, as a person reads it at a glance: seconds, minutes and seconds, or hours. */
export function formatDuration(intl: IntlShape, milliseconds: number): string {
	if (milliseconds < 1000) return intl.formatMessage(agentConversationMessages.durationInstant);
	const seconds = Math.round(milliseconds / 1000);
	if (seconds < 60) {
		return intl.formatMessage(agentConversationMessages.durationSeconds, { seconds });
	}
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) {
		return intl.formatMessage(agentConversationMessages.durationMinutes, {
			minutes,
			seconds: String(seconds % 60).padStart(2, '0'),
		});
	}
	return intl.formatMessage(agentConversationMessages.durationHours, {
		hours: Math.floor(minutes / 60),
		minutes: String(minutes % 60).padStart(2, '0'),
	});
}

/** A text's first line that is not blank, for a line that stands for all of it. */
export function firstLine(text: string): string {
	for (const line of text.slice(0, 2048).split('\n')) {
		const trimmed = line.trim();
		if (trimmed !== '') return trimmed;
	}
	return '';
}

/** How many lines a text has, counting a last line without a line break. */
export function lineCount(text: string): number {
	if (text === '') return 0;
	let count = 1;
	for (let found = text.indexOf('\n'); found >= 0; found = text.indexOf('\n', found + 1)) {
		if (found < text.length - 1) count += 1;
	}
	return count;
}

/** A text's first `count` lines. */
export function firstLines(text: string, count: number): string {
	let end = -1;
	for (let line = 0; line < count; line += 1) {
		end = text.indexOf('\n', end + 1);
		if (end < 0) return text;
	}
	return text.slice(0, end);
}

function normalizedFolder(path: string): string {
	const slashed = path.replaceAll('\\', '/').replace(/\/+$/u, '');
	return /^[a-z]:/iu.test(slashed) ? slashed.toLowerCase() : slashed;
}

/** Whether two paths name the same folder, whichever separator and drive-letter case they use. */
export function sameFolder(one: string, other: string | null): boolean {
	return other !== null && normalizedFolder(one) === normalizedFolder(other);
}

/** A path as a person in the workspace reads it: inside the workspace from it, otherwise whole. */
export function workspacePath(path: string, workspace: string | null): string {
	if (workspace === null) return path;
	const folder = normalizedFolder(workspace);
	const normalized = path.replaceAll('\\', '/');
	const compared = /^[a-z]:/iu.test(normalized) ? normalized.toLowerCase() : normalized;
	return compared.startsWith(`${folder}/`) ? normalized.slice(folder.length + 1) : path;
}
