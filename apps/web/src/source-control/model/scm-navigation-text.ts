import type { VirtualTreeRowLabel, VirtualTreeRowState } from '../../virtual-tree';

/** Characters of a row's text, as the tree's find matched them. */
type Highlights = VirtualTreeRowState['highlights'];

/** The matched characters a file's row shows: in its name, and in the folder after it. */
export interface ScmFileHighlights {
	readonly description: Highlights;
	readonly name: Highlights;
}

/**
 * What the find and typing match of a file's row that shows its folder: its name, else its path, as
 * VS Code's Source Control matches both in list view. A file at the repository's root has its name.
 */
export function scmFileNavigationLabel(
	name: string,
	folder: string,
	separator: string,
): VirtualTreeRowLabel {
	return folder === '' ? name : [name, `${folder}${separator}${name}`];
}

/** Where a file's label was matched, in the name and the folder its row shows. */
export function scmFileHighlights(
	{ highlightedLabel, highlights }: Pick<VirtualTreeRowState, 'highlightedLabel' | 'highlights'>,
	name: string,
	folder: string,
): ScmFileHighlights {
	if (highlightedLabel === 0) return { description: [], name: highlights };
	const within = (from: number, length: number): Highlights =>
		highlights.flatMap(({ end, start }) => {
			const range = { end: Math.min(end - from, length), start: Math.max(start - from, 0) };
			return range.start < range.end ? [range] : [];
		});
	return {
		description: within(0, folder.length),
		name: within(folder.length + 1, name.length),
	};
}
