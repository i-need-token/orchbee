/** What a piece of a glob stands for: a folder's name and slash any number of times, or a name's part. */
const GLOB_PIECES: Readonly<Record<string, string>> = {
	'*': String.raw`[^\\/]*`,
	'**/': String.raw`(?:.*[\\/])?`,
	'/': String.raw`[\\/]`,
};

/**
 * A regular expression's source for a glob of the kind languages declare, in which `**` is a whole
 * folder and a slash stands for either kind.
 */
export function fileGlobSource(glob: string): string {
	return glob.replaceAll(
		/\*\*\/|[$()*+./?[\\\]^{|}]/gu,
		(piece) => GLOB_PIECES[piece] ?? `\\${piece}`,
	);
}
