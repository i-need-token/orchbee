/** Splits a command line into words as a POSIX shell does for plain words and both quotes. */
export function splitShellWords(line: string): string[] {
	const words: string[] = [];
	let word = '';
	let started = false;
	let quote: '"' | "'" | null = null;
	for (const character of line) {
		if (quote !== null) {
			if (character === quote) quote = null;
			else word += character;
			continue;
		}
		if (character === '"' || character === "'") {
			quote = character;
			started = true;
		} else if (character === ' ' || character === '\t') {
			if (started) words.push(word);
			word = '';
			started = false;
		} else {
			word += character;
			started = true;
		}
	}
	if (started) words.push(word);
	return words;
}
