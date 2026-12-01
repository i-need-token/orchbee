import { relativeFilePath, type FilePathRules } from '../../file-session';

/** A tab that compares two texts: what it reads, and each text's folder, null for a new file's. */
export interface FileComparisonTab {
	readonly folders: readonly [left: string | null, right: string | null];
	readonly name: string;
	/** Whether both texts are called the same. */
	readonly sameName: boolean;
}

/** A tab of a file or of a change to one: what it reads, and the path of its file. */
export interface FileFolderTab {
	readonly name: string;
	readonly path: string;
}

/** Where the Workspace's files are: its root, null without one, and how its machine spells paths. */
export interface FileTabPlace {
	readonly root: string | null;
	readonly rules: FilePathRules;
}

const ELLIPSIS = '\u2026';
const UNC_PREFIX = '\\\\';

/**
 * Windows paths, drive or UNC, separate with a backslash and a relative path as its machine's do;
 * every other path with a slash.
 */
function separatorOf(path: string, place: FileTabPlace | null): '/' | '\\' {
	if (/^[A-Za-z]:[\\/]/u.test(path) || path.startsWith(UNC_PREFIX)) return '\\';
	return path.startsWith('/') || place === null ? '/' : place.rules.separator;
}

/** A path's file name, and the folder that holds it. */
export function splitFileTabPath(path: string): { readonly folder: string; readonly name: string } {
	const separator = separatorOf(path, null);
	const end = path.lastIndexOf(separator);
	if (end < 0) return { folder: '', name: path };
	const name = path.slice(end + 1);
	const folder = path.slice(0, end);
	// A file at a root keeps the root as its folder: `/` or `C:\`.
	if (folder === '' || /^[A-Za-z]:$/u.test(folder)) return { folder: folder + separator, name };
	return { folder, name };
}

/**
 * A path's folder as VS Code's labels tell it: below the Workspace's root relative to it, empty for
 * the root itself, and whole elsewhere or while the place is not known.
 */
export function fileTabFolder(path: string, place: FileTabPlace | null): string {
	const { folder } = splitFileTabPath(path);
	if (place === null || place.root === null) return folder;
	return relativeFilePath(folder, place.root, place.rules);
}

/**
 * The folders that tell the row's tabs apart, as VS Code's tabs show them by default: tabs that read
 * the same show the shortest part of their folders that no other of those folders contains. Empty
 * for every other tab, and for null, a tab that no folder tells apart.
 */
export function fileFolderDescriptions(
	tabs: readonly (FileFolderTab | null)[],
	place: FileTabPlace | null,
): readonly string[] {
	const parts = tabs.map((tab) =>
		tab === null ? null : { folder: fileTabFolder(tab.path, place), name: tab.name },
	);
	const foldersByName = new Map<string, Set<string>>();
	for (const part of parts) {
		if (part === null) continue;
		const folders = foldersByName.get(part.name) ?? new Set();
		foldersByName.set(part.name, folders.add(part.folder));
	}
	const told = new Map<string, ReadonlyMap<string, string>>();
	for (const [name, shared] of foldersByName) {
		// Tabs of one name in one folder need no description to tell them apart.
		if (shared.size < 2) continue;
		const folders = [...shared];
		const short = shortenFolders(folders, place);
		told.set(name, new Map(folders.map((folder, index) => [folder, short[index] ?? folder])));
	}
	return parts.map((part) => (part === null ? '' : (told.get(part.name)?.get(part.folder) ?? '')));
}

/** Both folders of a comparison, as VS Code's diff editor tells them; empty beside a new file's. */
export function fileComparisonFolders(
	[left, right]: FileComparisonTab['folders'],
	place: FileTabPlace | null,
): string {
	if (left === null || right === null) return '';
	return left === right ? right : shortenFolders([left, right], place).join(' - ');
}

/**
 * The folders that tell the row's comparisons apart, as VS Code's diff editors show them: both files'
 * where the files share a name, or where another comparison reads the same with files from other
 * folders, and empty otherwise; null for any other tab.
 */
export function fileComparisonDescriptions(
	tabs: readonly (FileComparisonTab | null)[],
	place: FileTabPlace | null,
): readonly (string | null)[] {
	const folderPairs = new Map<string, Set<string>>();
	for (const tab of tabs) {
		if (tab === null) continue;
		const pairs = folderPairs.get(tab.name) ?? new Set();
		pairs.add(JSON.stringify(tab.folders));
		folderPairs.set(tab.name, pairs);
	}
	return tabs.map((tab) => {
		if (tab === null) return null;
		const { folders, name, sameName } = tab;
		const told = (folderPairs.get(name)?.size ?? 0) === 1;
		return told && (!sameName || folders[0] === folders[1])
			? ''
			: fileComparisonFolders(folders, place);
	});
}

/**
 * The shortest run of folder names that no other folder contains, searched from the end, with an
 * ellipsis for each side it leaves out and the drive or root kept in front; a folder with no such
 * run shows whole.
 */
function shortenFolders(folders: readonly string[], place: FileTabPlace | null): readonly string[] {
	return folders.map((folder, index) => {
		const separator = separatorOf(folder, place);
		if (folder === '') return `.${separator}`;
		let prefix = '';
		let rest = folder;
		if (rest.startsWith(UNC_PREFIX)) {
			prefix = UNC_PREFIX;
			rest = rest.slice(UNC_PREFIX.length);
		} else if (rest.startsWith(separator)) {
			prefix = separator;
			rest = rest.slice(separator.length);
		} else if (rest.startsWith('~')) {
			prefix = '~';
			rest = rest.slice(1);
		}
		const segments = rest.split(separator);
		const others = folders.filter((_, otherIndex) => otherIndex !== index);
		for (let length = 1; length <= segments.length; length += 1) {
			for (let start = segments.length - length; start >= 0; start -= 1) {
				const run = segments.slice(start, start + length).join(separator);
				const endsFolder = start + length === segments.length;
				const contained = others.some((other) => {
					if (other === '' || !other.includes(run)) return false;
					// A run that ends the folder only collides with a folder that ends the same way.
					if (!endsFolder) return true;
					const bounded = start > 0 && other.includes(separator) ? separator + run : run;
					return other.endsWith(bounded);
				});
				if (contained) continue;
				return shortened(segments, start, length, prefix, separator);
			}
		}
		return folder;
	});
}

function shortened(
	segments: readonly string[],
	runStart: number,
	runLength: number,
	prefix: string,
	separator: string,
): string {
	let start = runStart;
	let length = runLength;
	let lead = '';
	const first = segments[0] ?? '';
	if (first.endsWith(':') || prefix !== '') {
		// The drive or root stays in front; a run right after it absorbs it.
		if (start === 1) {
			start = 0;
			length += 1;
		}
		lead = prefix + (start > 0 ? first + separator : '');
	}
	if (start > 0) lead += ELLIPSIS + separator;
	let label = lead + segments.slice(start, start + length).join(separator);
	if (start + length < segments.length) label += separator + ELLIPSIS;
	return label;
}
