/** A piece of a person's message: words as written, or a file it names, by the path it names. */
export type MessagePiece =
	| { readonly kind: 'text'; readonly text: string }
	| { readonly kind: 'file'; readonly path: string };

/** A message's text without the files it attached at its end, and those files in order. */
export interface AttachedAtEnd {
	readonly body: string;
	readonly files: readonly string[];
}

/**
 * `@` and a path, as an input box sends one and the Agents read it, where the `@` starts the text or
 * follows a space: in double quotes for a path with a space, else up to the next space.
 */
const REFERENCE = /(?<=^|\s)@(?:"([^"\n]+)"|([^\s"@][^\s@]*))/gu;
/** What ends a sentence after a path written without quotes, which stays the sentence's. */
const SENTENCE_END = /[.,;:!?)\]}'"。，；：！？）」』】]+$/u;
/** A whole path: from a drive, a share, the root or the home folder. */
const WHOLE_PATH = /^(?:[A-Za-z]:[\\/]|\\\\|\/|~[\\/])/u;
/** A file's name with an extension, as `index.ts` or `.env`, at the end of a path. */
const NAMED_FILE = /(?:^|[\\/])[^\\/]*\.[A-Za-z]\w*$/u;
/** A word after `@` that names something else: an address, or an Agent's resource such as `mcp:x`. */
const ELSEWHERE = /:\/\/|^[^\\/:]{2,}:/u;
/** A line with nothing on it but spaces, which ends a paragraph. */
const BLANK_LINE = /\n[^\S\n]*\n/gu;

/** A picture's name, by the kinds the view can show. */
const PICTURE = /[^\\/]\.(?:avif|bmp|gif|ico|jpe?g|jpe|png|svg|webp)$/iu;

/** Whether a path names a picture the view can show, by its extension. */
export function isPicture(path: string): boolean {
	return PICTURE.test(path);
}

/** A path with forward slashes and none at its end, as two ways of writing one path compare. */
function plainPath(path: string): string {
	return path.replaceAll('\\', '/').replace(/\/+$/u, '');
}

/** Whether two paths name one file, as a whole path and the part of it from the Agent's folder do. */
function samePath(one: string, other: string): boolean {
	const a = plainPath(one);
	const b = plainPath(other);
	return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

/**
 * Whether what follows an `@` surely names a file: one the Agent's record says the message attached,
 * or else a path in quotes, a whole path, or one whose last part has an extension. Any other word, as
 * a package's scope in `@types/node` or a person's name, stays as written.
 */
function namesFile(path: string, quoted: boolean, attached: readonly string[]): boolean {
	if (attached.some((file) => samePath(file, path))) return true;
	if (ELSEWHERE.test(path)) return false;
	return quoted || WHOLE_PATH.test(path) || NAMED_FILE.test(path);
}

/**
 * A message's text as words and the files it names, in order, `attached` being those the Agent's
 * record says it attached; together the pieces hold the whole text but for the `@` and the quotes of
 * each file named.
 */
export function messagePieces(text: string, attached: readonly string[]): MessagePiece[] {
	const pieces: MessagePiece[] = [];
	let end = 0;
	for (const match of text.matchAll(REFERENCE)) {
		const [whole, quoted, bare] = match;
		const path = quoted ?? bare?.replace(SENTENCE_END, '') ?? '';
		if (path === '' || !namesFile(path, quoted !== undefined, attached)) continue;
		if (match.index > end) pieces.push({ kind: 'text', text: text.slice(end, match.index) });
		pieces.push({ kind: 'file', path });
		end = match.index + (quoted === undefined ? path.length + 1 : whole.length);
	}
	if (end < text.length) pieces.push({ kind: 'text', text: text.slice(end) });
	return pieces;
}

/**
 * The files a message attached at its end, as an input box adds those the person picked for it: a
 * last paragraph of nothing but files it names, which the rest of the message, its body, goes
 * without. A message without one is all body.
 */
export function attachedAtEnd(text: string, attached: readonly string[]): AttachedAtEnd {
	const kept = text.trimEnd();
	let start = 0;
	for (const blank of kept.matchAll(BLANK_LINE)) start = blank.index + blank[0].length;
	const pieces = messagePieces(kept.slice(start), attached);
	const files = pieces.flatMap((piece) => (piece.kind === 'file' ? [piece.path] : []));
	const alone = pieces.every((piece) => piece.kind === 'file' || piece.text.trim() === '');
	if (files.length === 0 || !alone) return { body: text, files: [] };
	return { body: kept.slice(0, start).trimEnd(), files };
}

/**
 * A message that comes back into the input box: its body, and the files the box added to it, which
 * are those its last paragraph names alone, each by its whole path.
 */
export function comesBack(text: string): AttachedAtEnd {
	const { body, files } = attachedAtEnd(text, []);
	return files.every((path) => WHOLE_PATH.test(path)) ? { body, files } : { body: text, files: [] };
}

/** The files of `files` that none of `named` names, each once, in order. */
export function filesBesides(files: readonly string[], named: readonly string[]): string[] {
	const kept: string[] = [];
	for (const file of files) {
		if (![...named, ...kept].some((other) => samePath(other, file))) kept.push(file);
	}
	return kept;
}

/** A message's words on one line, each file it names by its name alone. */
export function messageLine(text: string, attached: readonly string[]): string {
	const pieces = messagePieces(text, attached);
	const names = fileNames(pieces.flatMap((piece) => (piece.kind === 'file' ? [piece.path] : [])));
	return pieces
		.map((piece) => (piece.kind === 'file' ? (names.get(piece.path) ?? piece.path) : piece.text))
		.join('')
		.replace(/\s+/gu, ' ')
		.trim();
}

/** A path's parts, by either separator. */
function partsOf(path: string): string[] {
	return path.split(/[\\/]+/u).filter((part) => part !== '');
}

/**
 * What names each of a message's files: its name, with as many folders before it as keep it apart
 * from another of them with the same name, as `cart/index.ts` beside `index.ts`.
 */
export function fileNames(paths: readonly string[]): ReadonlyMap<string, string> {
	const distinct = [...new Set(paths.map(plainPath))];
	const names = new Map<string, string>();
	for (const path of paths) {
		const own = partsOf(path);
		const plain = plainPath(path);
		const suffix = (parts: readonly string[], count: number): string =>
			parts.slice(-count).join('/');
		let count = 1;
		while (
			count < own.length &&
			distinct.some(
				(other) => other !== plain && suffix(partsOf(other), count) === suffix(own, count),
			)
		) {
			count += 1;
		}
		names.set(path, suffix(own, count) || path);
	}
	return names;
}
