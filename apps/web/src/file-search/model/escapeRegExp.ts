/** Escapes the characters a regular expression gives meaning to, as VS Code's `escapeRegExpCharacters`. */
export function escapeRegExp(text: string): string {
	return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}
