import { releaseNotesMessages, type MessageDescriptor } from '@orchbee/i18n';
import type { ReleaseNoteKind } from '@orchbee/release-notes';

/** What stands before the entries of a kind. */
export const RELEASE_NOTE_KIND_LABELS = {
	fixed: releaseNotesMessages.kindFixed,
	improved: releaseNotesMessages.kindImproved,
	new: releaseNotesMessages.kindNew,
} as const satisfies Readonly<Record<ReleaseNoteKind, MessageDescriptor>>;
