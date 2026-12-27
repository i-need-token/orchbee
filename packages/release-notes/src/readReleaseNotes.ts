import { z } from 'zod';

import { compareReleaseVersions } from './compareReleaseVersions';
import { parseReleaseNoteText, type ReleaseNoteSpan } from './parseReleaseNoteText';
import {
	RELEASE_NOTE_KINDS,
	RELEASE_NOTES_SCHEMA_VERSION,
	RELEASE_NOTES_SOURCE_LANGUAGE,
	type ReleaseNoteKind,
} from './release-note-format';

export interface ReleaseNotesEntry {
	readonly id: string;
	readonly kind: ReleaseNoteKind;
	/** The language the words are in: the one asked for, or English where it has none. */
	readonly language: string;
	readonly text: readonly ReleaseNoteSpan[];
	/** Absent on a small entry, whose text says it all. */
	readonly title: readonly ReleaseNoteSpan[] | null;
}

export interface ReleaseNotesVersion {
	/** The day of the release, as `YYYY-MM-DD`. */
	readonly date: string;
	readonly entries: readonly ReleaseNotesEntry[];
	readonly version: string;
}

// The bounds stand above what a version's files keep to, so a later format may allow more.
const recordSchema = z.record(z.string(), z.unknown());
const documentSchema = z.object({
	schemaVersion: z.literal(RELEASE_NOTES_SCHEMA_VERSION),
	versions: z.array(z.unknown()).max(2000),
	words: recordSchema,
});
const versionSchema = z.object({
	date: z.iso.date(),
	entries: z.array(z.unknown()).max(500),
	version: z
		.string()
		.max(64)
		.regex(/^\d+\.\d+\.\d+(?:-[\da-z.-]+)?$/iu),
});
const entrySchema = z.object({
	id: z.string().min(1).max(100),
	kind: z.enum(RELEASE_NOTE_KINDS),
});
const wordsSchema = z.object({
	text: z.string().min(1).max(4000),
	title: z.string().min(1).max(400).optional(),
});

function member(value: unknown, key: string): unknown {
	const record = recordSchema.safeParse(value);
	return record.success && Object.hasOwn(record.data, key) ? record.data[key] : undefined;
}

/**
 * The versions a document of release notes holds, newest first, in `language` where an entry has
 * it. A document published with a release comes from outside and may be written by a later Orchbee:
 * what this reader does not know, a member, a kind or an entry without words, is left out, and a
 * document of another schema holds nothing.
 */
export function readReleaseNotes(
	document: unknown,
	language: string,
): readonly ReleaseNotesVersion[] {
	const read = documentSchema.safeParse(document);
	if (!read.success) return [];
	const { versions, words } = read.data;
	return versions
		.flatMap((candidate): readonly ReleaseNotesVersion[] => {
			const facts = versionSchema.safeParse(candidate);
			if (!facts.success) return [];
			const { date, version } = facts.data;
			const spoken = [language, RELEASE_NOTES_SOURCE_LANGUAGE].map((tag) => ({
				tag,
				words: member(words[tag], version),
			}));
			const entries = facts.data.entries.flatMap((each): readonly ReleaseNotesEntry[] => {
				const entry = entrySchema.safeParse(each);
				if (!entry.success) return [];
				const { id, kind } = entry.data;
				for (const { tag, words: said } of spoken) {
					const own = wordsSchema.safeParse(member(said, id));
					if (!own.success) continue;
					const { text, title } = own.data;
					return [
						{
							id,
							kind,
							language: tag,
							text: parseReleaseNoteText(text),
							title: title === undefined ? null : parseReleaseNoteText(title),
						},
					];
				}
				return [];
			});
			return entries.length === 0 ? [] : [{ date, entries, version }];
		})
		.sort((left, right) => compareReleaseVersions(right.version, left.version));
}
