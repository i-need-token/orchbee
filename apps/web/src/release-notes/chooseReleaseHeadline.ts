import type { ReleaseNotesVersion } from '@orchbee/release-notes';

/** The words that stand for a whole update, and the language they are in. */
interface ReleaseHeadline {
	readonly language: string;
	readonly text: string;
}

/**
 * The one change of `versions`, newest first, that a line with no room for more names: the first new
 * thing with a title, or else the first title there is. Null where nothing has one.
 */
export function chooseReleaseHeadline(
	versions: readonly ReleaseNotesVersion[],
): ReleaseHeadline | null {
	const titled = versions.flatMap(({ entries }) =>
		entries.flatMap(({ kind, language, title }) =>
			title === null ? [] : [{ kind, language, text: title.map(({ text }) => text).join('') }],
		),
	);
	return titled.find(({ kind }) => kind === 'new') ?? titled[0] ?? null;
}
