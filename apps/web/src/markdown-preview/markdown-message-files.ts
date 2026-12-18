import { createContext } from 'react';

/**
 * The files a message's text names that the application found, which show as links that open them;
 * every other name shows as the message writes it.
 */
export interface MarkdownMessageFiles {
	readonly found: ReadonlySet<string>;
}

export const MarkdownMessageFilesContext = createContext<MarkdownMessageFiles | null>(null);

/** A piece of a run of text: as the message writes it, or a name of a file it may name. */
export interface MarkdownTextPiece {
	readonly text: string;
	readonly file: boolean;
}

/** The most names of one message that the application is asked about. */
const MOST_ASKED = 32;
/** The longest name asked about, as the longest path Windows takes by default. */
const LONGEST = 260;
/**
 * A run of the characters a file's path is written in, as one may stand in a sentence of any
 * language: letters and digits of the Latin alphabet and what joins them, folders' separators, and
 * a drive's letter before one.
 */
const RUN = /(?:\b[a-z]:(?=[\\/]))?[\w.~+@\\/-]+/giu;
/** A file's name with an extension that starts with a letter, as `cart.ts`, or a dot file's name. */
const FILE = /^(?:[\w~+@-][\w.~+@-]*\.[a-z][a-z\d]{0,9}|\.[a-z][\w.-]*)$/iu;
/** A path with a folder in it, as `src/cart.ts` or `C:\Users\dev`. */
const FOLDERS = /[^\\/][\\/]+[^\\/]/u;
/** A letter, which the last part of a path has, unlike a fraction such as `1/2`. */
const LETTER = /[a-z]/iu;
/** What ends a sentence or a clause rather than a name. */
const TRAILING = /[.-]+$/u;

/**
 * The name of a file a run of text may be, by one rule for everything a message writes: a run that
 * ends in a file's name, as `cart.ts`, or holds a folder, as `src/cart`; null for any other, as a
 * number such as `9.54` or a fraction such as `1/2`.
 */
function fileNameOf(run: string): string | null {
	const name = run.replace(TRAILING, '');
	if (name.length > LONGEST) return null;
	const last = name.split(/[\\/]/u).at(-1) ?? '';
	return FILE.test(last) || (LETTER.test(last) && FOLDERS.test(name)) ? name : null;
}

/** An inline code span's text as the name of a file it may be, whole; null where it is none. */
export function codeFileName(code: string): string | null {
	const text = code.trim();
	const run = text.match(RUN);
	return run?.length === 1 && run[0] === text ? fileNameOf(text) : null;
}

/** A run of text in pieces: as the message writes them, and the names of files they may be. */
export function textPieces(text: string): readonly MarkdownTextPiece[] {
	const pieces: MarkdownTextPiece[] = [];
	let written = 0;
	for (const match of text.matchAll(RUN)) {
		const name = fileNameOf(match[0]);
		if (name === null) continue;
		if (match.index > written) pieces.push({ file: false, text: text.slice(written, match.index) });
		pieces.push({ file: true, text: name });
		written = match.index + name.length;
	}
	if (written < text.length) pieces.push({ file: false, text: text.slice(written) });
	return pieces;
}

/**
 * The names of files a message's rendered text may name, each once in the order they first stand,
 * as many as the application is asked about: in its text and its tables' cells, and its inline code
 * spans whole, but not in its links or code blocks.
 */
export function messageFileNames(rendered: DocumentFragment): readonly string[] {
	const names = new Set<string>();
	const visit = (node: Node): void => {
		if (names.size >= MOST_ASKED) return;
		if (node instanceof Text) {
			for (const piece of textPieces(node.data)) if (piece.file) names.add(piece.text);
			return;
		}
		if (!(node instanceof Element || node instanceof DocumentFragment)) return;
		if (node instanceof Element) {
			if (node.localName === 'a' || node.localName === 'pre') return;
			if (node.localName === 'code') {
				const name = codeFileName(node.textContent);
				if (name !== null) names.add(name);
				return;
			}
		}
		for (const child of node.childNodes) visit(child);
	};
	visit(rendered);
	return [...names].slice(0, MOST_ASKED);
}
