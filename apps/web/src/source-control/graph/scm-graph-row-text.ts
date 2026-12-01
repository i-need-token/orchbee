import type { GitLogCommit } from '../../file-session';
import type { VirtualTreeRowLabel, VirtualTreeRowState } from '../../virtual-tree';

/** Characters of a text, as the tree's find matched them. */
type Highlights = VirtualTreeRowState['highlights'];

/** A commit message's first line. */
export function scmGraphSubject({ message }: Pick<GitLogCommit, 'message'>): string {
	return message.split('\n', 1)[0] ?? '';
}

/** What the find and typing match of an entry: its whole message, else its author. */
export function scmGraphNavigationLabel(message: string, author: string): VirtualTreeRowLabel {
	return [message, author];
}

/** The matched characters of an entry's label that its row shows: in its subject, or in its author. */
export function scmGraphHighlights(
	{ highlightedLabel, highlights }: Pick<VirtualTreeRowState, 'highlightedLabel' | 'highlights'>,
	{ message, subject }: { readonly message: string; readonly subject: string },
): { readonly author: Highlights; readonly subject: Highlights } {
	if (highlightedLabel !== 0) return { author: highlights, subject: [] };
	// A node's text is no part of what it is found by.
	const shown = Math.min(subject.length, message.length);
	return {
		author: [],
		subject: highlights.flatMap(({ end, start }) =>
			start < shown ? [{ end: Math.min(end, shown), start }] : [],
		),
	};
}
