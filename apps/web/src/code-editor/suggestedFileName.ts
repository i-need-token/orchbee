import type { languages } from './monaco-entry';

const PLAIN_TEXT = 'plaintext';

/** A name's extension with its dot; empty for a name whose only dot starts it. */
function extensionOf(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(dot) : '';
}

/**
 * The name VS Code suggests for a new file called `name` in a language: with the language's first
 * extension, unless it has one of them, or else the first file name of a language without extensions.
 */
export function suggestedFileName(
	declared: readonly languages.ILanguageExtensionPoint[],
	languageId: string,
	name: string,
): string {
	if (languageId === PLAIN_TEXT) return name;
	const language = declared.filter(({ id }) => id === languageId);
	const extensions = language.flatMap((each) => each.extensions ?? []);
	const extension = extensionOf(name);
	if (extensions.includes(extension)) return name;
	const [first] = extensions;
	if (first !== undefined) return `${name.slice(0, name.length - extension.length)}${first}`;
	const filenames = language.flatMap((each) => each.filenames ?? []);
	return filenames.includes(name) ? name : (filenames[0] ?? name);
}
