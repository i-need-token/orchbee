const files = import.meta.webpackContext('../versions', {
	recursive: true,
	regExp: /\/release\.json$/u,
});

/** The facts of every version with notes, as `release.json` holds them, in no particular order. */
export const releaseNotesVersions: readonly unknown[] = files.keys().map((file) => files(file));
