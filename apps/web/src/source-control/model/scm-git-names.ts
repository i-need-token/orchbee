/** What Git refuses in the name of a branch, tag or remote, each of which VS Code replaces with `-`. */
const REFUSED = new RegExp(
	[
		// A part that starts with a dot, and a name that ends with one.
		'^\\.',
		'/\\.',
		'\\.$',
		// A part that ends with `.lock`.
		'\\.lock$',
		'\\.lock/',
		'\\.\\.',
		'/$',
		'[~^:\\\\*\\s[]',
		'\\]$',
	].join('|'),
	'gu',
);

/** A tag or remote as VS Code names it from what was typed; empty when that names nothing. */
export function scmRefName(text: string): string {
	return text.trim().replace(REFUSED, '-');
}

/** A branch as VS Code names it from what was typed: without leading dashes, and as a tag is. */
export function scmBranchName(text: string): string {
	return scmRefName(text.trim().replace(/^-+/u, ''));
}
