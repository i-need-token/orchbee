/** A run of an entry's words: plain, or one of the marks the words may carry. */
export type ReleaseNoteSpan =
	| { readonly kind: 'code' | 'emphasis' | 'text'; readonly text: string }
	| { readonly href: string; readonly kind: 'link'; readonly text: string };

const MARKS = /`([^`]+)`|\*\*([^*`]+)\*\*|\[([^[\]`]+)\]\((https:\/\/[^\s()]+)\)/gu;

/**
 * Splits an entry's words at their marks: `code`, **emphasis** and [links](https://…), which a
 * release's page on GitHub reads the same way. Everything else is plain text as it stands, so words
 * from outside never fail to show.
 */
export function parseReleaseNoteText(source: string): readonly ReleaseNoteSpan[] {
	const spans: ReleaseNoteSpan[] = [];
	const addText = (text: string): void => {
		if (text !== '') spans.push({ kind: 'text', text });
	};
	let end = 0;
	for (const match of source.matchAll(MARKS)) {
		addText(source.slice(end, match.index));
		end = match.index + match[0].length;
		const [, code, emphasis, label, href] = match;
		if (code !== undefined) spans.push({ kind: 'code', text: code });
		else if (emphasis !== undefined) spans.push({ kind: 'emphasis', text: emphasis });
		else if (label !== undefined && href !== undefined) {
			spans.push({ href, kind: 'link', text: label });
		}
	}
	addText(source.slice(end));
	return spans;
}
