import type { FilePathRules } from '../../file-session';

/** A drive's root at the start of a Windows path, `C:\`. */
const WINDOWS_ROOT = /^[A-Za-z]:\\/u;
/** Characters no name holds: Windows refuses these, and every system refuses `/`. */
const WINDOWS_NAME_CHARACTERS = /[\\/:*?"<>|]/u;
/** Names Windows keeps for its devices, with or without an extension. */
const WINDOWS_DEVICE_NAMES = /^(?:con|prn|aux|clock\$|nul|lpt\d|com\d)(?:\..*)?$/iu;
/** The longest name most filesystems take. */
const MAXIMUM_NAME_LENGTH = 255;

/** The path a Save As picker's text names: the folder it lists, and the name after it. */
export interface SaveAsFieldPath {
	/** The folder, ending in the machine's separator, as `C:\repo\` or `/`. */
	readonly folder: string;
	/** What follows the folder: the file's name, or the start of one; empty after a separator. */
	readonly name: string;
}

/** What a file chosen to save as is, or the folder that would hold it. */
export type SaveAsEntryState = 'directory' | 'file' | 'missing';

/**
 * What VS Code's simple dialog makes of the file the person chose to save as: save it, ask before
 * replacing a file or creating its folder, or say why it cannot be used.
 */
export type SaveAsVerdict =
	| 'create-folder'
	| 'folder-exists'
	| 'invalid-name'
	| 'overwrite'
	| 'parent-missing'
	| 'save';

/**
 * Whether a file may take the name on the Workspace's machine, by VS Code's rules for a new file's
 * name: not blank, not `.` or `..`, at most 255 characters, without `/`, and on Windows without the
 * characters and device names Windows refuses or a trailing dot or space.
 */
export function isValidFileName(name: string, os: FilePathRules['os']): boolean {
	if (name.trim() === '' || name === '.' || name === '..') return false;
	if (name.length > MAXIMUM_NAME_LENGTH) return false;
	if (os !== 'windows') return !name.includes('/');
	return (
		!WINDOWS_NAME_CHARACTERS.test(name) &&
		!WINDOWS_DEVICE_NAMES.test(name) &&
		!name.endsWith('.') &&
		name === name.trim()
	);
}

/**
 * Reads a Save As picker's text as a path of the Workspace's machine, as VS Code's simple dialog
 * reads its field: `~` at the start stands for the home directory, a Windows path may use `/` for
 * `\`, and `.` and `..` folders resolve. The path must be absolute, from `/` or a drive's `C:\`; null
 * for text that is not.
 */
export function saveAsFieldPath(
	text: string,
	rules: FilePathRules,
	home: string,
): SaveAsFieldPath | null {
	const { os, separator } = rules;
	let path = os === 'windows' ? text.replaceAll('/', separator) : text;
	if (path === '~' || path.startsWith(`~${separator}`)) {
		path = `${home}${separator}${path.slice(1)}`;
	}
	const rootLength = os === 'windows' ? 3 : 1;
	if (os === 'windows' ? !WINDOWS_ROOT.test(path) : !path.startsWith('/')) return null;
	const folders: string[] = [];
	const segments = path.slice(rootLength).split(separator);
	let name = segments.pop() ?? '';
	if (name === '.' || name === '..') {
		segments.push(name);
		name = '';
	}
	for (const segment of segments) {
		if (segment === '..') folders.pop();
		else if (segment !== '' && segment !== '.') folders.push(segment);
	}
	const root = path.slice(0, rootLength);
	return {
		folder: folders.length === 0 ? root : `${root}${folders.join(separator)}${separator}`,
		name,
	};
}

/**
 * The part of a Save As picker's text it selects for a new name: the name at the end without its
 * extension, as VS Code's simple dialog selects it. A name that starts with its only dot is all name.
 */
export function saveAsNameSelection(text: string, name: string): readonly [number, number] {
	const dot = name.lastIndexOf('.');
	const start = text.length - name.length;
	return [start, start + (dot > 0 ? dot : name.length)];
}

/**
 * VS Code's checks of a file chosen to save as, in its order: a folder there cannot be replaced, a
 * file there is replaced only once the person agrees, and a new file needs a valid name in a folder,
 * which is created only once the person agrees. VS Code's check of a folder that takes no file is of a
 * file system that says so, which no machine's does; the write says why it fails there.
 */
export function saveAsVerdict(
	target: SaveAsEntryState,
	parent: SaveAsEntryState,
	name: string,
	os: FilePathRules['os'],
): SaveAsVerdict {
	if (target === 'directory') return 'folder-exists';
	if (target === 'file') return 'overwrite';
	if (!isValidFileName(name, os)) return 'invalid-name';
	switch (parent) {
		case 'directory':
			return 'save';
		case 'file':
			return 'parent-missing';
		case 'missing':
			return 'create-folder';
	}
}
