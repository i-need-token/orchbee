import type { languages } from './monaco-entry';

/** Monaco's language for text that no association claims. */
const PLAIN_TEXT = 'plaintext';

/** The most of a first line that can name a language, VS Code's limit. */
const FIRST_LINE_LENGTH = 1000;

/** Every line break Monaco splits text at. */
const LINE_BREAK = /\r\n|\r|\n/u;

/**
 * The language a file opens in, by VS Code's association rule: an exact file name wins, then the
 * longest extension the name ends with, both ignoring case, and a file no name claims goes by its
 * first line, which a language's pattern matches from the start. The language declared last wins a
 * tie, and a file nothing claims opens as plain text. Nothing of `text` past the first line counts.
 */
export function languageIdForPath(
	declared: readonly languages.ILanguageExtensionPoint[],
	path: string,
	text: string,
): string {
	const name = path
		.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
		.toLowerCase();
	let byExtension: { readonly id: string; readonly length: number } | undefined;
	for (let index = declared.length - 1; index >= 0; index -= 1) {
		const language = declared[index];
		if (language === undefined) continue;
		if (language.filenames?.some((filename) => filename.toLowerCase() === name) === true) {
			return language.id;
		}
		for (const extension of language.extensions ?? []) {
			const suffix = extension.toLowerCase();
			if (!name.endsWith(suffix)) continue;
			if (byExtension === undefined || suffix.length > byExtension.length) {
				byExtension = { id: language.id, length: suffix.length };
			}
		}
	}
	return byExtension?.id ?? languageIdForFirstLine(declared, text) ?? PLAIN_TEXT;
}

function languageIdForFirstLine(
	declared: readonly languages.ILanguageExtensionPoint[],
	text: string,
): string | undefined {
	const [line = ''] = text.slice(0, FIRST_LINE_LENGTH).split(LINE_BREAK, 1);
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
