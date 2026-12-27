// What the files of a version may hold. scripts/release-notes.mjs reads this module too, through
// Node's type stripping, so it imports nothing.

/** What an entry is, in the order its groups show. */
export const RELEASE_NOTE_KINDS = ['new', 'improved', 'fixed'] as const;

export type ReleaseNoteKind = (typeof RELEASE_NOTE_KINDS)[number];

/** The language every entry has, whose words stand in where another language has none. */
export const RELEASE_NOTES_SOURCE_LANGUAGE = 'en-US';

/** The form of the published document. A member it gains changes no number: readers skip it. */
export const RELEASE_NOTES_SCHEMA_VERSION = 1;
