/** VS Code's simple incremental naming: "name copy", then "name copy 2", and so on. */
export function incrementedName(name: string, directory: boolean): string {
	const dot = directory ? -1 : name.lastIndexOf('.');
	const prefix = dot > 0 ? name.slice(0, dot) : name;
	const extension = dot > 0 ? name.slice(dot) : '';
	const numbered = /^(.+ copy)(?: (\d+))?$/u.exec(prefix);
	if (numbered === null) return `${prefix} copy${extension}`;
	const number = numbered[2] === undefined ? 1 : Number.parseInt(numbered[2], 10);
	return `${numbered[1] ?? prefix} ${number + 1}${extension}`;
}
