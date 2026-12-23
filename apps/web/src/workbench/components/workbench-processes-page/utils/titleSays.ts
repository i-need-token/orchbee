/** `cmd` writes two spaces after the program in its title, and npm leaves out a separate `--`. */
function wordsOf(text: string): readonly string[] {
	return text.split(/\s+/u).filter((word) => word !== '' && word !== '--');
}

/** Whether a terminal's title says a command already, as a shell's does while the command runs. */
export function titleSays(title: string, command: string): boolean {
	const said = wordsOf(title);
	const wanted = wordsOf(command);
	return said.some((_word, start) => wanted.every((word, at) => said[start + at] === word));
}
