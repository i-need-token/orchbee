import type { VirtualTreeRowState } from '../../virtual-tree';

/** Characters of a row's text, as the tree's find matched them. */
type Highlights = VirtualTreeRowState['highlights'];

/** The matched characters a file's row shows: in its name, and in the folder after it. */
export interface ScmFileHighlights {
	readonly description: Highlights;
	readonly name: Highlights;
}

/**
 * What the find and typing match of a file's row that shows its folder: its name, then its path, as
 * VS Code's Source Control matches both in list view. A file at the repository's root has its name.
 */
export function scmFileNavigationText(name: string, folder: string): string {
	return folder === '' ? name : `${name}\n${folder}/${name}`;
}

/** Ranges in order, those that meet joined, as a label draws them. */
function joined(ranges: Highlights): Highlights {
	const result: { end: number; start: number }[] = [];
	for (const { end, start } of [...ranges].sort((one, other) => one.start - other.start)) {
		const last = result.at(-1);
		if (last === undefined || last.end < start) result.push({ end, start });
		else last.end = Math.max(last.end, end);
	}
	return result;
}

/** Where a file's text was matched, in the name and the folder its row shows. */
export function scmFileHighlights(
	highlights: Highlights,
	name: string,
	folder: string,
): ScmFileHighlights {
	const within = (from: number, length: number): Highlights =>
		highlights.flatMap(({ end, start }) => {
			const range = { end: Math.min(end - from, length), start: Math.max(start - from, 0) };
			return range.start < range.end ? [range] : [];
		});
	const path = name.length + 1;
	return {
		description: within(path, folder.length),
		name: joined([
			...within(0, name.length),
			...(folder === '' ? [] : within(path + folder.length + 1, name.length)),
		]),
	};
}
