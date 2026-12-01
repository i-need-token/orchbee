import type { FileNameComparer } from './file-name-order';

interface FileFoldersOptions<File> {
	/** VS Code's `compareFileNames` for the locale: numeric, ignoring case and accents. */
	readonly compareNames: FileNameComparer;
	readonly pathOf: (file: File) => string;
	/** The Worker's separator. */
	readonly separator: '/' | '\\';
}

/** A folder's entries as VS Code's trees of files list them, each sorted by name. */
export interface FileFolderEntries<File> {
	readonly files: readonly { readonly file: File; readonly name: string }[];
	/** The folders, which come before the files. */
	readonly folders: readonly FileFolder<File>[];
}

interface FileFolder<File> extends FileFolderEntries<File> {
	/** The folders a compact row stands for, outermost first; one name without compaction. */
	readonly names: readonly string[];
	/** The innermost folder's path. */
	readonly path: string;
}

interface FolderNode<File> {
	readonly files: { readonly file: File; readonly name: string }[];
	readonly folders: Map<string, FolderNode<File>>;
	readonly path: string;
}

/** A folder's entries: folders first, then files, each by name; single-folder chains merge. */
function entriesOf<File>(
	node: FolderNode<File>,
	options: FileFoldersOptions<File>,
): FileFolderEntries<File> {
	const { compareNames } = options;
	const folders = [...node.folders.entries()].sort(([one], [other]) => compareNames(one, other));
	return {
		files: node.files.sort((one, other) => compareNames(one.name, other.name)),
		folders: folders.map(([name, child]) => {
			const names = [name];
			let innermost = child;
			// A folder whose only entry is a folder merges with it, as VS Code's compact folders do.
			while (innermost.files.length === 0 && innermost.folders.size === 1) {
				const only = innermost.folders.entries().next();
				if (only.done === true) break;
				const [nextName, next] = only.value;
				names.push(nextName);
				innermost = next;
			}
			return { ...entriesOf(innermost, options), names, path: innermost.path };
		}),
	};
}

/** The folders of files below a root, whose own path the entries leave out. */
export function fileFolders<File>(
	root: string,
	files: readonly File[],
	options: FileFoldersOptions<File>,
): FileFolderEntries<File> {
	const { pathOf, separator } = options;
	const prefix = root.endsWith(separator) ? root : `${root}${separator}`;
	const top: FolderNode<File> = { files: [], folders: new Map(), path: prefix.slice(0, -1) };
	for (const file of files) {
		const path = pathOf(file);
		const relative = path.startsWith(prefix)
			? path.slice(prefix.length)
			: path.slice(path.lastIndexOf(separator) + 1);
		const segments = relative.split(separator);
		const name = segments.pop() ?? '';
		let node = top;
		for (const segment of segments) {
			let child = node.folders.get(segment);
			if (child === undefined) {
				child = { files: [], folders: new Map(), path: `${node.path}${separator}${segment}` };
				node.folders.set(segment, child);
			}
			node = child;
		}
		node.files.push({ file, name });
	}
	return entriesOf(top, options);
}
