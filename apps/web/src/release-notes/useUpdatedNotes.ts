import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import * as React from 'react';

import { selectUpdateNotes } from './selectUpdateNotes';
import { useReleaseNotes } from './useReleaseNotes';

const NO_VERSIONS: readonly ReleaseNotesVersion[] = [];

/**
 * What the update from `since` to `version`, which runs now, brought, newest first and in the
 * window's language, as this build has it; empty until it is loaded. Where nothing says which
 * version ran before, that is what `version` alone changed.
 */
export function useUpdatedNotes(
	since: string | null,
	version: string,
): readonly ReleaseNotesVersion[] {
	const notes = useReleaseNotes();
	return React.useMemo(() => {
		if (notes.kind !== 'read') return NO_VERSIONS;
		return since === null
			? notes.versions.filter((entry) => entry.version === version)
			: selectUpdateNotes(notes.versions, { from: since, to: version });
	}, [notes, since, version]);
}
