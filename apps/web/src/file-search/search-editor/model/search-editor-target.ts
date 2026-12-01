import type { FilePathRules } from '../../../file-session';

/** What VS Code's search results show for the text a one-line preview left out. */
const SKIPPED = /⟪ ([0-9]+) characters skipped ⟫/gu;
const FILE_LINE = /^(\S.*):$/u;
const RESULT_LINE = /^(\s+)(\d+)(: | {2})/u;

/** The place a line of the results shows. */
interface SearchEditorTarget {
	/** The path the file's line names it by. */
	readonly label: string;
	/** Where in the file, from 0; null for a line that names the file. */
	readonly place: { readonly column: number; readonly line: number } | null;
}

/** The column of the file's line that a column of a results line after its number shows. */
function sourceColumn(text: string, column: number): number {
	let skipped = 0;
	for (const match of text.matchAll(SKIPPED)) {
		const [mark, count] = match;
		if (column < match.index + mark.length) return Math.min(column, match.index) + skipped;
		skipped += Number(count) - mark.length;
	}
	return column + skipped;
}

/**
 * What a place in a search editor's results shows, by its 1-based line and column, as VS Code's Go to
 * Definition reads them: a line of a file, or the file a line names; null anywhere else.
 */
export function searchEditorTarget(
	lineAt: (line: number) => string,
	{ column, line }: { readonly column: number; readonly line: number },
): SearchEditorTarget | null {
	const text = lineAt(line);
	const [, named] = FILE_LINE.exec(text) ?? [];
	if (named !== undefined) return { label: named, place: null };
	const [prefix, , number] = RESULT_LINE.exec(text) ?? [];
	if (prefix === undefined || number === undefined) return null;
	for (let above = line - 1; above >= 1; above -= 1) {
		const [, label] = FILE_LINE.exec(lineAt(above)) ?? [];
		if (label === undefined) continue;
		const at = sourceColumn(text.slice(prefix.length), Math.max(column - 1 - prefix.length, 0));
		return { label, place: { column: at, line: Number(number) - 1 } };
	}
	return null;
}

/** What a file's line calls it: its path below the folder searched, or its whole path outside it. */
export function searchEditorLabel(path: string, root: string | null, rules: FilePathRules): string {
	if (root === null) return path;
	const folder = root.endsWith(rules.separator) ? root : `${root}${rules.separator}`;
	const within = rules.caseSensitive
		? path.startsWith(folder)
		: path.toLowerCase().startsWith(folder.toLowerCase());
	return within ? path.slice(folder.length) : path;
}

/** The path of a file that a line of the results calls `label`; null for one that names none. */
export function searchEditorPath(
	label: string,
	root: string | null,
	rules: FilePathRules,
): string | null {
	const absolute =
		rules.os === 'windows' ? /^(?:[A-Za-z]:)?[/\\]/u.test(label) : label.startsWith('/');
	if (absolute) return label;
	if (root === null) return null;
	const folder = root.endsWith(rules.separator) ? root : `${root}${rules.separator}`;
	return `${folder}${label}`;
}
