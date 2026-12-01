/** VS Code's type of a file by its name: a glob of all from its first dot, or the name without one. */
export function searchFileTypeGlob(name: string): string {
	const dot = name.indexOf('.');
	return dot < 0 ? name : `*${name.slice(dot)}`;
}

/** Files to include or exclude with `glob` after the globs they name, unless they name it already. */
export function withSearchGlob(globs: string, glob: string): string {
	if (globs.trim() === '') return glob;
	return globs.split(',').some((each) => each.trim() === glob) ? globs : `${globs}, ${glob}`;
}
