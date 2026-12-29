import type { ReleaseNotesVersion } from '@orchbee/release-notes';

import { selectUpdateNotes } from './selectUpdateNotes';

/**
 * What the update from `since` to `version`, which runs now, brought. Where nothing says which
 * version ran before, that is what `version` alone changed.
 */
export function selectUpdatedNotes(
	versions: readonly ReleaseNotesVersion[],
	{ since, version }: { readonly since: string | null; readonly version: string },
): readonly ReleaseNotesVersion[] {
	return since === null
		? versions.filter((entry) => entry.version === version)
		: selectUpdateNotes(versions, { from: since, to: version });
}
