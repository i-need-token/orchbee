interface ReleaseNotesFiles {
	(file: string): unknown;
	keys(): string[];
}

/** One language's words of every version, by version: each file stands in its version's folder. */
export function collectReleaseNotesWords(
	files: ReleaseNotesFiles,
): Readonly<Record<string, unknown>> {
	return Object.fromEntries(files.keys().map((file) => [file.split('/').at(-2), files(file)]));
}
