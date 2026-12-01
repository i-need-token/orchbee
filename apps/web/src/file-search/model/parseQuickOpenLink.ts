/** What a link typed in Quick Open names. */
export type QuickOpenLink =
	/** An address, as it is typed. */
	| { readonly address: string; readonly kind: 'address' }
	/** A file of the Workspace's machine. */
	| {
			readonly kind: 'file';
			/** The place in it, such as `L3`, empty for none. */
			readonly fragment: string;
			/** Its path, which starts with `/`, before the drive of a Windows one as well. */
			readonly path: string;
	  };

/** A scheme longer than a drive's letter, an authority, a path, and a fragment after any query. */
const LINK = /^([a-z][a-z0-9+.-]+):\/\/([^/?#]*)([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/isu;
const REFUSED_SCHEMES: ReadonlySet<string> = new Set(['command', 'data', 'javascript', 'private']);

/** Percent-encoded text as it reads, or as it stands where it is encoded wrong. */
function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

function isWebAddress(text: string, authority: string): boolean {
	try {
		return new URL(text).host !== '' && authority !== '';
	} catch {
		return false;
	}
}

/**
 * The link that text typed in Quick Open is, as VS Code's tells one by its scheme and `://`; null for
 * other text. A link with blanks or backslashes in it, of a scheme that runs something, or that is no
 * address of its scheme is invalid.
 */
export function parseQuickOpenLink(text: string): QuickOpenLink | 'invalid' | null {
	const link = LINK.exec(text);
	if (link === null) return null;
	const [, typedScheme = '', authority = '', path = '', fragment = ''] = link;
	const scheme = typedScheme.toLowerCase();
	if (/[\s\\]/u.test(text) || REFUSED_SCHEMES.has(scheme)) return 'invalid';
	if (authority === '' && decoded(path).startsWith('//')) return 'invalid';
	if ((scheme === 'http' || scheme === 'https') && !isWebAddress(text, authority)) return 'invalid';
	return scheme === 'file' && authority === ''
		? { fragment: decoded(fragment), kind: 'file', path: decoded(path) }
		: { address: text, kind: 'address' };
}
