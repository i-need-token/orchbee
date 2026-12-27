import { agentConversationMessages, type IntlShape } from '@orchbee/i18n';

/** How long something took, in a sentence: seconds, minutes and seconds, or hours and minutes. */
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
			seconds: seconds % 60,
		});
	}
	return intl.formatMessage(agentConversationMessages.durationHours, {
		hours: Math.floor(minutes / 60),
		minutes: minutes % 60,
	});
}

type ShortUnit = 'day' | 'hour' | 'minute' | 'second' | 'week';

/** A unit of time as English shortens it, the form the Sidebar's times have in every language. */
function shortUnit(unit: ShortUnit): Intl.NumberFormat {
	return new Intl.NumberFormat('en-US', { style: 'unit', unit, unitDisplay: 'narrow' });
}

const HOURS = shortUnit('hour');
const MINUTES = shortUnit('minute');
const SECONDS = shortUnit('second');

/** A time in one unit, as a list has room for it: `5m`, `2h` or `3d`. */
export function shortTime(count: number, unit: ShortUnit): string {
	return shortUnit(unit).format(count);
}

/** The units an age is told in, the longest first, with the milliseconds each holds. */
const AGES = [
	['week', 7 * 86_400_000],
	['day', 86_400_000],
	['hour', 3_600_000],
	['minute', 60_000],
] as const;
/** An age this long is told by its date, which is easier to place. */
const DATED = 5 * 7 * 86_400_000;

/** How long before `now` something was, at the end of a row: `5m`, `2h`, `3d`, `2w`, then its date. */
export function formatAge(intl: IntlShape, time: number, now: number): string {
	const age = now - time;
	if (age >= DATED) {
		const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
		return intl.formatDate(
			time,
			sameYear ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' },
		);
	}
	for (const [unit, length] of AGES) {
		if (age >= length) return shortTime(Math.floor(age / length), unit);
	}
	return intl.formatRelativeTime(0, 'second', { numeric: 'auto' });
}

/** How long something took or has gone on, at the end of a line: `18s`, `2m 5s` or `1h 4m`. */
export function formatElapsed(milliseconds: number): string {
	const seconds = Math.floor(milliseconds / 1000);
	if (seconds < 60) return SECONDS.format(seconds);
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${MINUTES.format(minutes)} ${SECONDS.format(seconds % 60)}`;
	return `${HOURS.format(Math.floor(minutes / 60))} ${MINUTES.format(minutes % 60)}`;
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

/** A path's last part, the name a person knows the file by. */
export function fileName(path: string): string {
	const trimmed = path.replace(/[\\/]+$/u, '');
	const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
	return slash < 0 ? trimmed : trimmed.slice(slash + 1);
}

/** A span of code, whose text has no marks. */
const CODE_SPAN = /(`+)(.+?)\1/gu;
/** Stands for a span of code while the marks around it come off. */
const CODE_PLACE = '\uE000';

/** A line of Markdown as the words it shows: the marks of links, pictures, stressed text and code come off. */
function wordsOfLine(line: string): string {
	const spans: string[] = [];
	const marked = line
		.replaceAll(CODE_PLACE, '')
		.replace(CODE_SPAN, (_span: string, _marks: string, code: string) => {
			spans.push(code);
			return CODE_PLACE;
		});
	return marked
		.replace(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1')
		.replace(/(\*\*|__|~~)(?=\S)(.+?)(?<=\S)\1/gu, '$2')
		.replace(/(?<![\p{L}\p{N}*_])([*_])(?![\s*_])(.+?)(?<![\s*_])\1(?![\p{L}\p{N}*_])/gu, '$2')
		.replaceAll(CODE_PLACE, () => spans.shift() ?? '');
}

/**
 * The first line of a Markdown text as the words it shows, for a line that has no room to render it:
 * a heading, quote or list mark at its start and the marks of strong text, code and links come off.
 */
export function firstMarkdownLine(text: string): string {
	return wordsOfLine(firstLine(text).replace(/^(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/u, ''));
}

/** A line of Markdown that shows no words: a code block's fence, a rule, or what is under a table's head. */
const WORDLESS =
	/^\s*(?:`{3,}[^`]*|~{3,}.*|(?:[-*_=]\s*){3,}|\|?(?:\s*:?-+:?\s*\|)+(?:\s*:?-+:?\s*)?)$/u;
/** What makes a line a heading, a quote, an item of a list, or a task of one. */
const LINE_MARKS = /^\s*(?:(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?))+/u;

/** A Markdown text as the words it shows, all in one line, for a line that says how it starts. */
export function markdownWords(text: string): string {
	return text
		.split('\n')
		.filter((line) => !WORDLESS.test(line))
		.map((line) => {
			const words = line.replace(LINE_MARKS, '');
			return wordsOfLine(/^\s*\|.*\|\s*$/u.test(words) ? words.replaceAll('|', ' ') : words);
		})
		.join(' ')
		.replace(/\s+/gu, ' ')
		.trim();
}

const TOKENS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, notation: 'compact' });
const TOKENS_CLOSELY = new Intl.NumberFormat('en-US', {
	maximumFractionDigits: 1,
	notation: 'compact',
});

/** A number of tokens in the short form that makers of models give it in every language: `8.4K`, `104K`, `1.2M`. */
export function tokenCount(tokens: number): string {
	const closely = tokens < 10_000 || tokens >= 1_000_000;
	return (closely ? TOKENS_CLOSELY : TOKENS).format(tokens);
}
