import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import * as React from 'react';

import { selectUpdatedNotes } from './selectUpdatedNotes';
import { useReleaseNotes } from './useReleaseNotes';

const NO_VERSIONS: readonly ReleaseNotesVersion[] = [];

/**
 * What the update from `since`, null where nothing says which version that was, to `version`, which
 * runs now, brought, newest first and in the window's language, as this build has it; empty until it
 * is loaded.
 */
export function useUpdatedNotes(
	since: string | null,
	version: string,
): readonly ReleaseNotesVersion[] {
	const notes = useReleaseNotes();
	return React.useMemo(
		() =>
			notes.kind === 'read' ? selectUpdatedNotes(notes.versions, { since, version }) : NO_VERSIONS,
		[notes, since, version],
	);
}
