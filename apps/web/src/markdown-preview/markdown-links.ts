import type { FilePathRules } from '../file-session';

/** What a link of a Markdown document names. */
export type MarkdownLinkTarget =
	/** An address outside the machine's files. */
	| { readonly address: string; readonly kind: 'address' }
	/** A path as the document writes it, and a place in what it names, empty for none. */
	| { readonly fragment: string; readonly kind: 'path'; readonly path: string }
	/** A place in the document itself, empty for its start. */
	| { readonly fragment: string; readonly kind: 'place' };

/** The folders a Markdown document's own paths start from; null where there is none. */
export interface MarkdownPathFolders {
	/** The document's folder, which a path starts from. */
	readonly document: string | null;
	/** The Workspace's root, which a path that starts with `/` starts from. */
	readonly root: string | null;
}

/** Lines and columns, from 1, that a link's fragment names in a file. */
export interface MarkdownLinkRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

const DRIVE = /^[a-z]:[\\/]/iu;
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;
const LOCATION = /^L?(\d+)(?:,(\d+))?(?:-L?(\d+)(?:,(\d+))?)?$/iu;

/** Percent-encoded text as it reads, or as it stands where it is encoded wrong. */
function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** What `href` names, as a Markdown document or the HTML in it writes a link or an image's source. */
export function markdownLinkTarget(href: string): MarkdownLinkTarget {
	if (SCHEME.test(href) && !DRIVE.test(decoded(href))) return { address: href, kind: 'address' };
	const [beforeFragment = '', ...rest] = href.split('#');
	const fragment = decoded(rest.join('#'));
	const path = decoded(beforeFragment.split('?')[0] ?? '');
	return path === '' ? { fragment, kind: 'place' } : { fragment, kind: 'path', path };
}

/**
 * The address a link names a file by, at the lines named with it, empty for none, which
 * `markdownLinkTarget` reads the path back from as it is.
 */
export function markdownFileAddress(path: string, lines = ''): string {
	const written = path.replaceAll('%', '%25').replaceAll('#', '%23').replaceAll('?', '%3F');
	return lines === '' ? written : `${written}#${lines}`;
}

/**
 * The path that a document's link or image means, in the machine's own form: from the document's
 * folder, or from the Workspace's root where it starts with `/`, as VS Code resolves it. A Windows
 * path that starts with a drive stands as it is. Null where it has no folder to start from.
 */
export function resolveMarkdownPath(
	path: string,
	folders: MarkdownPathFolders,
	rules: FilePathRules,
): string | null {
	const windows = rules.os === 'windows';
	const fromRoot = path.startsWith('/') || (windows && path.startsWith('\\'));
	let start = fromRoot ? folders.root : folders.document;
	let below = path;
	if (windows && DRIVE.test(path)) {
		start = `${path.slice(0, 2).toUpperCase()}\\`;
		below = path.slice(3);
	}
	if (start === null || (windows && !DRIVE.test(start))) return null;
	const rootLength = windows ? 3 : 1;
	const segments: string[] = [];
	const written = `${start.slice(rootLength)}${rules.separator}${below}`;
	for (const segment of written.split(windows ? /[\\/]/u : '/')) {
		if (segment === '..') segments.pop();
		else if (segment !== '' && segment !== '.') segments.push(segment);
	}
	return `${start.slice(0, rootLength)}${segments.join(rules.separator)}`;
}

/**
 * The lines a link's fragment names, such as `L3` or `3,1-L5,4`, in the order they stand in the file,
 * as VS Code reads them; null for a fragment that names none.
 */
export function markdownLinkRange(fragment: string): MarkdownLinkRange | null {
	const match = LOCATION.exec(fragment);
	if (match === null) return null;
	const [, line = '', column = '1', endLine, endColumn = '1'] = match;
	const first = { column: Math.max(1, Number(column)), line: Number(line) };
	const last =
		endLine === undefined
			? first
			: { column: Math.max(1, Number(endColumn)), line: Number(endLine) };
	if (first.line === 0 || last.line === 0) return null;
	const inOrder =
		first.line < last.line || (first.line === last.line && first.column <= last.column);
	const [start, end] = inOrder ? [first, last] : [last, first];
	return {
		endColumn: end.column,
		endLineNumber: end.line,
		startColumn: start.column,
		startLineNumber: start.line,
	};
}
