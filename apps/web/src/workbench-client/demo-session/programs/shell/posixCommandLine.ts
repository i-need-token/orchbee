/** The characters a word may hold and still be typed bare. */
const BARE_WORD = /^[\w.:,+@%=/-]+$/u;

/**
 * `program` and `args` as the line Orchbee types into a POSIX shell to start an Agent, which reads
 * back as exactly those words: a word of only safe characters stays bare, unless it starts with
 * `=`, which zsh expands; any other is single-quoted, each `'` written as `'\''`.
 */
export function posixCommandLine(program: string, args: readonly string[]): string {
	return [program, ...args]
		.map((word) =>
			BARE_WORD.test(word) && !word.startsWith('=') ? word : `'${word.replaceAll("'", "'\\''")}'`,
		)
		.join(' ');
}
