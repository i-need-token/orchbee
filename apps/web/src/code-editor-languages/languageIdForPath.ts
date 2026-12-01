import type { languages } from 'monaco-editor/editor/editor.api';

import { BUILT_IN_LANGUAGES } from './built-in-languages';
import { fileGlobSource } from './fileGlobSource';

type DeclaredLanguages = readonly languages.ILanguageExtensionPoint[];

/** Monaco's language for text that no association claims. */
const PLAIN_TEXT = 'plaintext';

/** The most of a first line that can name a language, VS Code's limit. */
const FIRST_LINE_LENGTH = 1000;

/** Every line break Monaco splits text at. */
const LINE_BREAK = /\r\n|\r|\n/u;

/** Only a POSIX machine's path starts with a slash, and only there a backslash is part of a name. */
function fileName(path: string): string {
	const separator = path.startsWith('/')
		? path.lastIndexOf('/')
		: Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
	return path.slice(separator + 1);
}

/**
 * The language a file opens in, by VS Code's association rule: an exact file name wins, then the
 * longest glob, which one with a slash matches against the whole path, then the longest ending of the
 * name, all ignoring case, and a file no name claims goes by its first line, which a language's
 * pattern matches from the start. The language declared last wins a tie, VS Code's own languages win
 * over the ones Monaco adds to them, and a file nothing claims opens as plain text. Nothing of `text`
 * past the first line counts.
 */
export function languageIdForPath(declared: DeclaredLanguages, path: string, text: string): string {
	const lowered = path.toLowerCase();
	const name = fileName(lowered);
	return (
		languageIdForName(BUILT_IN_LANGUAGES, lowered, name) ??
		languageIdForName(declared, lowered, name) ??
		languageIdForFirstLine(BUILT_IN_LANGUAGES, text) ??
		languageIdForFirstLine(declared, text) ??
		PLAIN_TEXT
	);
}

function languageIdForName(
	declared: DeclaredLanguages,
	path: string,
	name: string,
): string | undefined {
	let byGlob: { readonly id: string; readonly length: number } | undefined;
	let byExtension: { readonly id: string; readonly length: number } | undefined;
	for (let index = declared.length - 1; index >= 0; index -= 1) {
		const language = declared[index];
		if (language === undefined) continue;
		const { extensions = [], filenamePatterns = [], filenames = [], id } = language;
		if (filenames.some((filename) => filename.toLowerCase() === name)) return id;
		for (const glob of filenamePatterns) {
			if (byGlob !== undefined && glob.length <= byGlob.length) continue;
			const expression = new RegExp(`^${fileGlobSource(glob)}$`, 'iu');
			if (!expression.test(glob.includes('/') ? path : name)) continue;
			byGlob = { id, length: glob.length };
		}
		for (const extension of extensions) {
			if (byExtension !== undefined && extension.length <= byExtension.length) continue;
			if (!name.endsWith(extension.toLowerCase())) continue;
			byExtension = { id, length: extension.length };
		}
	}
	return (byGlob ?? byExtension)?.id;
}

function languageIdForFirstLine(declared: DeclaredLanguages, text: string): string | undefined {
	const start = text.startsWith('\uFEFF') ? 1 : 0;
	const [line = ''] = text.slice(start, start + FIRST_LINE_LENGTH).split(LINE_BREAK, 1);
	if (line === '') return undefined;
	for (let index = declared.length - 1; index >= 0; index -= 1) {
		const language = declared[index];
		const pattern = language?.firstLine ?? '';
		if (pattern === '') continue;
		if (new RegExp(pattern.startsWith('^') ? pattern : `^${pattern}`).test(line)) {
			return language?.id;
		}
	}
	return undefined;
}
