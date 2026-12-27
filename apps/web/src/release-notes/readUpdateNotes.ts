import {
	compareReleaseVersions,
	readReleaseNotes,
	type ReleaseNotesVersion,
} from '@orchbee/release-notes';

/** The version that runs, and the one the update brings. */
interface UpdateRange {
	readonly offered: string;
	readonly running: string;
}

/**
 * What an update brings, newest first and in `language`, from the text of the document its release
 * published: every version after the one that runs up to the offered one, those skipped between them
 * included. A text that cannot be read holds nothing.
 */
export function readUpdateNotes(
	text: string,
	{ offered, running }: UpdateRange,
	language: string,
): readonly ReleaseNotesVersion[] {
	let document: unknown;
	try {
		document = JSON.parse(text);
	} catch {
		return [];
	}
	return readReleaseNotes(document, language).filter(
		({ version }) =>
			compareReleaseVersions(version, running) > 0 && compareReleaseVersions(version, offered) <= 0,
	);
}
