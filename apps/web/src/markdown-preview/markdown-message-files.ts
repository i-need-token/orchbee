import { createContext } from 'react';

/**
 * The files a message's text names that the application found, which show as links that open them;
 * every other name shows as the message writes it.
 */
export interface MarkdownMessageFiles {
	readonly found: ReadonlySet<string>;
}

export const MarkdownMessageFilesContext = createContext<MarkdownMessageFiles | null>(null);

/** A file a message may name, and the lines it says to look at there. */
export interface MarkdownFileMention {
	readonly name: string;
	/** The lines as a link's fragment names them, such as `L3` or `L3-L8`; empty for none. */
	readonly lines: string;
}

/** A piece of a run of text: as the message writes it, or a file it may name. */
interface MarkdownTextPiece {
	readonly text: string;
	readonly file: MarkdownFileMention | null;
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
/** The lines written right behind a file's name: `:3`, `:3:14` with a column, `:3-8` or `#L3-L8`. */
const LINES = /^(?::(\d+)(?::(\d+)|-(\d+))?|#L(\d+)(?:-L?(\d+))?)(?![\w:])/u;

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

/** The lines written right behind a file's name, and how long they are written. */
function linesBehind(text: string): { readonly lines: string; readonly length: number } {
	const match = LINES.exec(text);
	if (match === null) return { length: 0, lines: '' };
	const [written, line, column, end, hashLine, hashEnd] = match;
	const first = line ?? hashLine ?? '';
	const last = end ?? hashEnd;
	const start = column === undefined ? `L${first}` : `L${first},${column}`;
	return { length: written.length, lines: last === undefined ? start : `${start}-L${last}` };
}

/** An inline code span's text as the file it may name, whole; null where it names none. */
export function codeFile(code: string): MarkdownFileMention | null {
	const [first, second] = textPieces(code.trim());
	return second === undefined ? (first?.file ?? null) : null;
}

/** A run of text in pieces: as the message writes them, and the files they may name. */
export function textPieces(text: string): readonly MarkdownTextPiece[] {
	const pieces: MarkdownTextPiece[] = [];
	let written = 0;
	for (const match of text.matchAll(RUN)) {
		const name = fileNameOf(match[0]);
		if (name === null) continue;
		const end = match.index + name.length;
		const { length, lines } = linesBehind(text.slice(end));
		if (match.index > written) pieces.push({ file: null, text: text.slice(written, match.index) });
		written = end + length;
		pieces.push({ file: { lines, name }, text: text.slice(match.index, written) });
	}
	if (written < text.length) pieces.push({ file: null, text: text.slice(written) });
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
			for (const { file } of textPieces(node.data)) if (file !== null) names.add(file.name);
			return;
		}
		if (!(node instanceof Element || node instanceof DocumentFragment)) return;
		if (node instanceof Element) {
			if (node.localName === 'a' || node.localName === 'pre') return;
			if (node.localName === 'code') {
				const file = codeFile(node.textContent);
				if (file !== null) names.add(file.name);
				return;
			}
		}
		for (const child of node.childNodes) visit(child);
	};
	visit(rendered);
	return [...names].slice(0, MOST_ASKED);
}
