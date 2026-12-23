/** What every shell takes as it stands. */
const PLAIN = /^[\p{L}\p{N}_./@:=+,-]+$/u;

/** Stand in a command for what is still to be typed. */
export const MISSING_MESSAGE = '<message>';
export const MISSING_NAME = '<name>';

/** One argument as a shell reads it back, whichever of the usual ones that is. */
function argument(text: string): string {
	if (text === MISSING_MESSAGE || text === MISSING_NAME || PLAIN.test(text)) return text;
	if (!text.includes("'")) return `'${text}'`;
	return /["$`\\!]/u.test(text) ? `'${text.replaceAll("'", String.raw`'\''`)}'` : `"${text}"`;
}

/** A Git command as it would be typed; what is null or false is left out. */
export function gitCommand(...words: readonly (string | false | null)[]): string {
	const given = words.filter((word) => word !== null && word !== false);
	return ['git', ...given.map(argument)].join(' ');
}

/** Commands that run one after the other, each only once the one before it did its work. */
export function gitCommands(...commands: readonly (string | false | null)[]): string {
	return commands.filter((command) => command !== null && command !== false).join(' && ');
}
