import {
	RELEASE_NOTE_KINDS,
	type ReleaseNoteKind,
	type ReleaseNoteSpan,
	type ReleaseNotesVersion,
} from '@orchbee/release-notes';

/** The entries of a kind that a card names. */
export interface ReleaseHighlights {
	readonly entries: readonly {
		readonly id: string;
		readonly language: string;
		readonly words: readonly ReleaseNoteSpan[];
	}[];
	readonly kind: ReleaseNoteKind;
}

/** The lines all entries of a card may take. */
const LINES = 8;

/**
 * What a card says of `versions`, newest first, where not every entry has room. The entries with a
 * title, which are the larger changes, come before the others, whose text takes two lines, and each
 * kind has its turn, so that many of one do not push out the rest.
 */
export function chooseReleaseHighlights(
	versions: readonly ReleaseNotesVersion[],
): readonly ReleaseHighlights[] {
	const all = versions.flatMap(({ entries, version }) =>
		entries.map((entry) => ({ ...entry, id: `${version} ${entry.id}` })),
	);
	const chosen = new Set<string>();
	let room = LINES;
	for (const { lines, titled } of [
		{ lines: 1, titled: true },
		{ lines: 2, titled: false },
	]) {
		const kinds = RELEASE_NOTE_KINDS.map((kind) =>
			all.filter((entry) => entry.kind === kind && (entry.title !== null) === titled),
		);
		for (let turn = 0; kinds.some((entries) => turn < entries.length); turn += 1) {
			for (const entries of kinds) {
				const entry = entries[turn];
				if (entry === undefined || room < lines) continue;
				chosen.add(entry.id);
				room -= lines;
			}
		}
	}
	return RELEASE_NOTE_KINDS.map((kind) => ({
		entries: all
			.filter((entry) => entry.kind === kind && chosen.has(entry.id))
			.map(({ id, language, text, title }) => ({ id, language, words: title ?? text })),
		kind,
	})).filter(({ entries }) => entries.length > 0);
}
