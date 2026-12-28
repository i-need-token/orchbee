import { compareReleaseVersions, type ReleaseNotesVersion } from '@orchbee/release-notes';

/** What an update brings: every version after `from` up to `to`, those skipped between included. */
export function selectUpdateNotes(
	versions: readonly ReleaseNotesVersion[],
	{ from, to }: { readonly from: string; readonly to: string },
): readonly ReleaseNotesVersion[] {
	return versions.filter(
		({ version }) =>
			compareReleaseVersions(version, from) > 0 && compareReleaseVersions(version, to) <= 0,
	);
}
