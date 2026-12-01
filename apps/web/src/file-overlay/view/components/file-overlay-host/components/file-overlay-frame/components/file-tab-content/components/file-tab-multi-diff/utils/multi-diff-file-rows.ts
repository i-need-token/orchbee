import {
	compareFilePaths,
	isFilePathWithin,
	type FileNameComparer,
} from '../../../../../../../../../../../file-session';
import type { FileOverlayDiffView } from '../../../../../../../../../../model';
import type { FileOverlayPlace } from '../../../../../../../../../file-overlay-contract';

/** A listed file: its diff's key in the list, and its path. */
interface MultiDiffFile {
	readonly key: string;
	readonly path: string;
}

/** A row of a multi-diff's file list: a file, or in its tree a folder with the rows below it. */
export type MultiDiffFileRow<File extends MultiDiffFile> =
	| { readonly file: File; readonly key: string; readonly kind: 'file' }
	| {
			readonly key: string;
			readonly kind: 'folder';
			readonly name: string;
			readonly path: string;
			readonly rows: readonly MultiDiffFileRow<File>[];
	  };

/** A segment of the files' paths, with the files that end there. */
interface PathNode<File> {
	readonly children: Map<string, PathNode<File>>;
	readonly files: File[];
	readonly name: string;
	readonly path: string;
}

function pathNode<File>(name: string, path: string): PathNode<File> {
	return { children: new Map(), files: [], name, path };
}

/** A path's segments; a root has one, such as `C:`, or an empty one for `/`. */
function segmentsOf(path: string, separator: string): readonly string[] {
	const segments = path.split(separator);
	return segments.length > 1 && segments.at(-1) === '' ? segments.slice(0, -1) : segments;
}

/**
 * How many segments of the files' paths the tree leaves out: the Workspace's root, so that their
 * folders show even when they share one, or else the folder that holds them all.
 */
function hiddenSegments(paths: readonly string[], { root, rules }: FileOverlayPlace): number {
	const { separator } = rules;
	const [first = [], ...others] = paths.map((path) => segmentsOf(path, separator).slice(0, -1));
	let common = first;
	for (const folder of others) {
		const differing = common.findIndex((segment, index) => segment !== folder[index]);
		if (differing >= 0) common = common.slice(0, differing);
	}
	return root !== null && isFilePathWithin(common.join(separator), root, rules)
		? segmentsOf(root, separator).length
		: common.length;
}

function treeRows<File extends MultiDiffFile>(
	node: PathNode<File>,
	compareNames: FileNameComparer,
): readonly MultiDiffFileRow<File>[] {
	const children = [...node.children.values()].sort((one, other) => {
		const oneHolds = one.children.size > 0;
		if (oneHolds !== other.children.size > 0) return oneHolds ? -1 : 1;
		return compareNames(one.name, other.name);
	});
	// A deleted file can share its path with a folder that came in its place.
	return children.flatMap((child): readonly MultiDiffFileRow<File>[] => {
		const files = child.files.map(fileRow);
		if (child.children.size === 0) return files;
		const { name, path } = child;
		const rows = treeRows(child, compareNames);
		return [...files, { key: `folder:${path}`, kind: 'folder', name, path, rows }];
	});
}

function fileRow<File extends MultiDiffFile>(file: File): MultiDiffFileRow<File> {
	return { file, key: `file:${file.key}`, kind: 'file' };
}

/**
 * The rows of a multi-diff's file list, as VS Code's orders them like its Source Control view: the
 * files by path, or their tree with folders first.
 */
export function multiDiffFileRows<File extends MultiDiffFile>(
	files: readonly File[],
	viewMode: FileOverlayDiffView['fileList']['viewMode'],
	place: FileOverlayPlace,
	compareNames: FileNameComparer,
): readonly MultiDiffFileRow<File>[] {
	const { separator } = place.rules;
	if (viewMode === 'list') {
		return [...files]
			.sort((one, other) => compareFilePaths(one.path, other.path, separator, compareNames))
			.map(fileRow);
	}
	const hidden = hiddenSegments(
		files.map(({ path }) => path),
		place,
	);
	const top = pathNode<File>('', '');
	for (const file of files) {
		const segments = segmentsOf(file.path, separator);
		let node = top;
		for (let index = hidden; index < segments.length; index += 1) {
			const name = segments[index] ?? '';
			let child = node.children.get(name);
			if (child === undefined) {
				child = pathNode(name, segments.slice(0, index + 1).join(separator));
				node.children.set(name, child);
			}
			node = child;
		}
		node.files.push(file);
	}
	return treeRows(top, compareNames);
}

/** The files of the rows in their order, which the diffs follow. */
export function multiDiffFilesOf<File extends MultiDiffFile>(
	rows: readonly MultiDiffFileRow<File>[],
): readonly File[] {
	return rows.flatMap((row): readonly File[] =>
		row.kind === 'file' ? [row.file] : multiDiffFilesOf(row.rows),
	);
}
