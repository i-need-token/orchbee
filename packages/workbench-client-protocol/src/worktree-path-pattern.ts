/**
 * The Worktree path pattern, mirrored from `worktree_path` in the Rust Workbench protocol: where a
 * new checkout goes, written once as `worktrees.path` and resolved for each repository and branch.
 * Both bindings consume `schemas/workbench/v1/worktree-path-conformance-v1.json`, so a preview
 * names the folder the Server creates. Resolution is lexical and never touches the filesystem.
 */

const MAXIMUM_PATTERN_BYTES = 4096;
const MAXIMUM_PATH_BYTES = 4096;
const REPO = '{repo}';
const BRANCH = '{branch}';
const utf8 = new TextEncoder();

/** Why a pattern is refused, named as the Server's diagnostics name it. */
export type WorktreePathPatternRefusal = 'invalid-path' | 'missing-branch' | 'unknown-variable';

type Part = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'repo' | 'branch' };

/** Unicode general category Cc, as Rust's `char::is_control`. */
const CONTROL = /\p{Cc}/u;

function parts(
	text: string,
): { readonly parts: readonly Part[] } | { readonly refusal: WorktreePathPatternRefusal } {
	if (
		text.trim() === '' ||
		utf8.encode(text).length > MAXIMUM_PATTERN_BYTES ||
		CONTROL.test(text)
	) {
		return { refusal: 'invalid-path' };
	}
	const found: Part[] = [];
	let rest = text;
	for (let start = rest.search(/[{}]/u); start !== -1; start = rest.search(/[{}]/u)) {
		if (start > 0) found.push({ kind: 'text', text: rest.slice(0, start) });
		const tail = rest.slice(start);
		if (tail.startsWith(REPO)) {
			found.push({ kind: 'repo' });
			rest = tail.slice(REPO.length);
		} else if (tail.startsWith(BRANCH)) {
			found.push({ kind: 'branch' });
			rest = tail.slice(BRANCH.length);
		} else {
			return { refusal: 'unknown-variable' };
		}
	}
	if (rest !== '') found.push({ kind: 'text', text: rest });
	return found.some((part) => part.kind === 'branch')
		? { parts: found }
		: { refusal: 'missing-branch' };
}

/** Why `text` is not a Worktree path pattern, or null when it is one. */
export function worktreePathPatternRefusal(text: string): WorktreePathPatternRefusal | null {
	const parsed = parts(text);
	return 'refusal' in parsed ? parsed.refusal : null;
}

/** Whether the pattern starts in the home folder: `~` alone or followed by a separator. */
function worktreePathStartsAtHome(text: string): boolean {
	return text === '~' || text.startsWith('~/') || text.startsWith('~\\');
}

/**
 * The folder a branch's checkout takes: letters, digits, `-`, `_` and `.` stay, any other character
 * becomes `-`, runs of `-` collapse, and `-` and `.` leave both ends. A name with nothing left is
 * `worktree`.
 */
function worktreeFolderName(branch: string): string {
	let folder = '';
	for (const character of branch) {
		// Rust's `char::is_alphanumeric`: the Alphabetic property or a Numeric category.
		if (/^[\p{Alphabetic}\p{N}_.]$/u.test(character)) folder += character;
		else if (!folder.endsWith('-')) folder += '-';
	}
	folder = folder.replace(/^[-.]+|[-.]+$/gu, '');
	return folder === '' ? 'worktree' : folder;
}

function isWindowsAbsolute(path: string): boolean {
	return /^(?:\\\\\?\\)?[A-Za-z]:[\\/]/u.test(path);
}

function absolute(text: string, windows: boolean): boolean {
	return windows ? !text.startsWith('/') && isWindowsAbsolute(text) : text.startsWith('/');
}

function separator(path: string, windows: boolean): '/' | '\\' {
	if (!windows) return '/';
	if (path.startsWith('\\\\?\\')) return '\\';
	return path.charAt(2) === '\\' ? '\\' : '/';
}

function repositoryName(root: string, windows: boolean): string {
	const name = root
		.split(windows ? /[\\/]/u : /\//u)
		.filter((part) => part !== '' && part !== '.')
		.at(-1);
	if (name === undefined || name === '..' || name === '?' || (windows && name.endsWith(':'))) {
		return 'repository';
	}
	return name;
}

/** The absolute `path` with `.` and `..` resolved; null for a `..` above the root. */
function normalize(path: string, windows: boolean): string | null {
	const join = separator(path, windows);
	const verbatim = windows && path.startsWith('\\\\?\\');
	let root: string;
	let rest: string;
	if (!windows) {
		root = '/';
		rest = path.slice(1);
	} else if (verbatim) {
		root = `${path.slice(0, 6)}\\`;
		rest = path.slice(6);
	} else {
		root = `${path.slice(0, 2)}${join}`;
		rest = path.slice(2);
	}
	let splitter = /\//u;
	if (verbatim) splitter = /\\/u;
	else if (windows) splitter = /[\\/]/u;
	const components: string[] = [];
	for (const piece of rest.split(splitter)) {
		if (piece === '' || piece === '.') continue;
		if (piece === '..') {
			if (components.pop() === undefined) return null;
			continue;
		}
		components.push(piece);
	}
	return `${root}${components.join(join)}`;
}

function under(folder: string): string | null {
	const join = folder.startsWith('/') || !folder.includes('\\') ? '/' : '\\';
	const pattern = `${folder.replace(/[\\/]+$/u, '')}${join}${REPO}${join}${BRANCH}`;
	return worktreePathPatternRefusal(pattern) === null ? pattern : null;
}

/**
 * The pattern the earlier `worktrees.directory` setting stands for, as a settings page shows it:
 * the folder as written when it starts at `~` or is absolute, else under the folder of
 * `settingsFile`, where a relative folder starts; then the repository's folder name and the
 * branch's under it. Null when they make no pattern.
 */
export function worktreePathForDirectory(
	folder: string,
	settingsFile: string | null,
): string | null {
	if (worktreePathStartsAtHome(folder) || folder.startsWith('/') || isWindowsAbsolute(folder)) {
		return under(folder);
	}
	if (settingsFile === null) return null;
	const end = Math.max(settingsFile.lastIndexOf('/'), settingsFile.lastIndexOf('\\'));
	if (end === -1) return null;
	const join = settingsFile.startsWith('/') || !settingsFile.includes('\\') ? '/' : '\\';
	return under(`${settingsFile.slice(0, end)}${join}${folder}`);
}

function substitute(
	parsed: readonly Part[],
	root: string,
	branch: string | null,
	groupName: string | undefined,
): string {
	let text = '';
	for (const part of parsed) {
		if (part.kind === 'text') text += part.text;
		else if (part.kind === 'repo') text += groupName ?? repositoryName(root, !root.startsWith('/'));
		else text += branch === null ? BRANCH : worktreeFolderName(branch);
	}
	return text;
}

/**
 * Where a checkout of `branch` goes for the repository at `repositoryRoot`, as a form or settings
 * page shows it: a leading `~` stays as written, and a null branch keeps `{branch}`. With a
 * `groupName` for `{repo}`, where the folder goes that holds a worktree of the branch of each of
 * several repositories, the first of which is at `repositoryRoot`. Null where
 * {@link resolveWorktreePath} is.
 */
export function worktreePathExample(
	pattern: string,
	repositoryRoot: string,
	branch: string | null,
	groupName?: string,
): string | null {
	const parsed = parts(pattern);
	if ('refusal' in parsed) return null;
	if (worktreePathStartsAtHome(pattern)) {
		return substitute(parsed.parts, repositoryRoot, branch, groupName);
	}
	return resolveWorktreePath(pattern, repositoryRoot, branch, groupName);
}

/**
 * The pattern that puts every checkout where `path` puts the one of `branch`: the last folder that
 * names the branch takes each branch's own name, else the folder itself does. Null where there is no
 * such folder, as at a drive's root, or where a brace in the path would be read as a variable.
 */
export function worktreePathPatternFor(path: string, branch: string | null): string | null {
	const windows = !path.startsWith('/');
	const folder = absolute(path, windows) ? normalize(path, windows) : null;
	if (folder === null || /[{}]/u.test(folder)) return null;
	const join = separator(folder, windows);
	const pieces = folder.split(join);
	// The root stands before the first folder: nothing, `C:`, or `\\?\C:`.
	const first = folder.startsWith('\\\\?\\') ? 4 : 1;
	const last = pieces.length - 1;
	if (last < first || pieces[last] === '') return null;
	const name = branch === null ? null : worktreeFolderName(branch);
	let named = last;
	let replaced: string = BRANCH;
	for (let index = last; name !== null && index >= first; index -= 1) {
		const folderForBranch = withBranchVariable(pieces[index] ?? '', name);
		if (folderForBranch === null) continue;
		named = index;
		replaced = folderForBranch;
		break;
	}
	pieces[named] = replaced;
	const pattern = pieces.join(join);
	return worktreePathPatternRefusal(pattern) === null ? pattern : null;
}

/** `folder` with the last whole word `name` in it as `{branch}`; null where it has none. */
function withBranchVariable(folder: string, name: string): string | null {
	const partOfWord = (character: string | undefined): boolean =>
		character !== undefined && /[\p{Alphabetic}\p{N}]/u.test(character);
	for (let at = folder.lastIndexOf(name); at !== -1; at = folder.lastIndexOf(name, at - 1)) {
		const end = at + name.length;
		if (!partOfWord(folder[at - 1]) && !partOfWord(folder[end]))
			return `${folder.slice(0, at)}${BRANCH}${folder.slice(end)}`;
		if (at === 0) break;
	}
	return null;
}

/**
 * Where a checkout of `branch` goes for the repository whose main checkout is `repositoryRoot`, an
 * absolute path; without a branch yet, `{branch}` stays in the path for a preview. A path absolute
 * in the repository's own grammar stands as written; any other starts in the repository's folder.
 * Null for a refused pattern, one that still starts at `~`, one absolute only in the other
 * platform's grammar, a `..` above the root, or a result over the bound.
 */
function resolveWorktreePath(
	pattern: string,
	repositoryRoot: string,
	branch: string | null,
	groupName: string | undefined,
): string | null {
	const parsed = parts(pattern);
	if ('refusal' in parsed) return null;
	const windows = !repositoryRoot.startsWith('/');
	const text = substitute(parsed.parts, repositoryRoot, branch, groupName);
	if (worktreePathStartsAtHome(text)) return null;
	let joined: string;
	if (absolute(text, windows)) {
		joined = text;
	} else if (
		text.startsWith('/') ||
		(windows && text.startsWith('\\')) ||
		/^[A-Za-z]:/u.test(text)
	) {
		return null;
	} else {
		const join = separator(repositoryRoot, windows);
		const relative = windows ? text.replaceAll(/[\\/]/gu, join) : text;
		joined = `${repositoryRoot.replace(windows ? /[\\/]+$/u : /\/+$/u, '')}${join}${relative}`;
	}
	const path = normalize(joined, windows);
	return path === null || utf8.encode(path).length > MAXIMUM_PATH_BYTES ? null : path;
}
