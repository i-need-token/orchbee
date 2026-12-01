import type { GitLogCommit } from '../../file-session';

/** Characters of a text, as the tree's find matched them. */
interface Range {
	readonly end: number;
	readonly start: number;
}

/** A commit message's first line. */
export function scmGraphSubject({ message }: Pick<GitLogCommit, 'message'>): string {
	return message.split('\n', 1)[0] ?? '';
}

/** What the find and typing match of an entry: its whole message, then its author. */
export function scmGraphNavigationText(message: string, author: string): string {
	return `${message}\n${author}`;
}

/** The matched characters of an entry's text that its row shows: in its subject, and in its author. */
export function scmGraphHighlights(
	highlights: readonly Range[],
	{ message, subject }: { readonly message: string; readonly subject: string },
): { readonly author: readonly Range[]; readonly subject: readonly Range[] } {
	const author = message.length + 1;
	// A node's text is no part of what it is found by.
	const shown = Math.min(subject.length, message.length);
	return {
		author: highlights.flatMap(({ end, start }) =>
			start < author ? [] : [{ end: end - author, start: start - author }],
		),
		subject: highlights.flatMap(({ end, start }) =>
			start < shown ? [{ end: Math.min(end, shown), start }] : [],
		),
	};
}
