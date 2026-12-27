/** The language a file's name says its code is in, as the end of the name or the name itself has it. */
export function codeLanguage(path: string): string {
	const name = path.split(/[\\/]/u).at(-1) ?? path;
	return name.slice(name.lastIndexOf('.') + 1);
}
