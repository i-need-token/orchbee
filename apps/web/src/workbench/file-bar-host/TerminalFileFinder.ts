import {
	fileNameComparer,
	filePathChild,
	filePathKey,
	isExcludedByDefault,
	isFilePathWithin,
	readFileSnapshot,
	relativeFilePath,
	type FileEntry,
	type FileList,
	type FilePathRules,
	type FileSessionHold,
	type FileSessionRegistry,
} from '../../file-session';
import { FILE_SEARCH_DEFAULT_EXCLUDES } from '../../file-search';
import type { WorkbenchTerminalFileMatch } from '../types/workbench-terminal-surface';
import { terminalLinkPaths } from './terminal-link-paths';
import type { TerminalFileLinkPlace } from './TerminalFileLinkProbe';

/** How many files one look gives, and how many folders, as a mention's menu lists them. */
const MOST_FILES = 20;
const MOST_FOLDERS = 6;
/** How much of the folder itself a look without a query gives. */
const MOST_ENTRIES = 40;
/**
 * How long the files a finder listed stay after its last question, so that the next `@` the person
 * types takes one request rather than a walk of the folder.
 */
const LIST_LINGER_MS = 60_000;
/** What a glob takes as more than a name's own letters. */
const GLOB_CHARACTERS = /[*?[\]{}!]/u;

/** A path a conversation names never starts from the home folder. */
function noHome(): Promise<null> {
	return Promise.resolve(null);
}

/** The files under where one terminal stands, listed once for every look while they stay. */
class FinderList {
	/** Lets the list go once nothing has asked of it for a while. */
	linger: ReturnType<typeof setTimeout> | undefined;
	readonly root: string;
	readonly rules: FilePathRules;
	readonly #hold: FileSessionHold;
	readonly #list: FileList;

	constructor(hold: FileSessionHold, root: string, rules: FilePathRules) {
		this.root = root;
		this.rules = rules;
		this.#hold = hold;
		// The files VS Code's Quick Open lists: those the default excludes and the ignore files leave.
		this.#list = hold.session.search.list({
			excludes: FILE_SEARCH_DEFAULT_EXCLUDES,
			folders: [root],
			followSymlinks: true,
			includes: [],
			useIgnoreFiles: true,
			useParentIgnoreFiles: false,
		});
	}

	get list(): FileList {
		return this.#list;
	}

	/**
	 * What a look without a query gives: the files and folders of `named` that are still there, in
	 * its order, then what the folder itself holds, as the Explorer shows and orders it but without
	 * what its ignore files leave out.
	 */
	async top(
		named: readonly string[],
		signal: AbortSignal,
	): Promise<readonly WorkbenchTerminalFileMatch[] | null> {
		const { root, rules } = this;
		const { tree } = this.#hold.session;
		const start = { home: noHome, root: null, rules, standing: Promise.resolve(root) };
		const places = await Promise.all(named.map((path) => terminalLinkPaths(path, start)));
		const below = places
			.flatMap((found) => found?.slice(0, 1) ?? [])
			.filter((path) => isFilePathWithin(path, root, rules));
		// The folder stays loaded until the session closes, as a File Bar that shows the same files may
		// have loaded it too and a release would end the changes it hears of.
		const [stated, listed] = await Promise.all([
			below.length === 0 ? null : tree.stat(below, signal),
			tree.list({ ignoreRoot: root, path: root }, signal),
		]);
		if (signal.aborted) return null;
		const matches = new Map<string, WorkbenchTerminalFileMatch>();
		const add = (path: string, folder: boolean): void => {
			const key = filePathKey(path, rules);
			if (key === filePathKey(root, rules) || matches.has(key)) return;
			matches.set(key, { kind: folder ? 'folder' : 'file', path: mentionPath(path, this) });
		};
		for (const item of stated?.kind === 'ok' ? stated.value : []) {
			if (item.kind === 'entry') add(item.path, item.entry.type === 'directory');
		}
		if (listed.kind === 'error') return matches.size === 0 ? null : [...matches.values()];
		const isFolder = ({ type }: FileEntry): boolean => type === 'directory';
		const compareNames = fileNameComparer();
		const entries = listed.value.entries
			.filter(
				({ ignored, name, unrepresentable }) =>
					!ignored && !unrepresentable && !isExcludedByDefault(name),
			)
			.sort(
				(one, other) =>
					Number(isFolder(other)) - Number(isFolder(one)) || compareNames(one.name, other.name),
			);
		for (const entry of entries.slice(0, MOST_ENTRIES)) {
			add(filePathChild(root, entry.name, rules), isFolder(entry));
		}
		return [...matches.values()];
	}

	close(): void {
		clearTimeout(this.linger);
		this.#list.close();
		this.#hold.release();
	}
}

/** A path below the root as an Agent reads it after `@`: with forward slashes on every machine. */
function mentionPath(path: string, list: FinderList): string {
	const below = relativeFilePath(path, list.root, list.rules);
	return list.rules.separator === '/' ? below : below.split(list.rules.separator).join('/');
}

/**
 * The files and folders under where a terminal stands, for the `@` of the conversation of the Agent
 * it runs: the files by VS Code's fuzzy match of their paths, as Quick Open finds them, and the
 * folders whose names hold what was typed; before anything is typed, the ones named so far and what
 * the folder itself holds. The list is made once, on the machine of the terminal's files, and
 * answers every later look while it stays, a little after the last one. `clear` lets everything go.
 */
export class TerminalFileFinder {
	#registry: FileSessionRegistry | null = null;
	readonly #lists = new Map<string, Promise<FinderList | null>>();

	/**
	 * The best matches for `query`, paths below where the terminal stands; for an empty one, `named`,
	 * paths from there or whole ones, and what the folder holds. Null where none can be listed.
	 */
	async find(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		query: string,
		named: readonly string[],
		signal: AbortSignal,
	): Promise<readonly WorkbenchTerminalFileMatch[] | null> {
		if (registry !== this.#registry) this.clear();
		this.#registry = registry;
		const key = place.presentationId;
		let made = this.#lists.get(key);
		if (made === undefined) {
			made = this.#make(registry, place);
			this.#lists.set(key, made);
		}
		const list = await made;
		if (list === null) {
			if (this.#lists.get(key) === made) this.#lists.delete(key);
			return null;
		}
		clearTimeout(list.linger);
		try {
			if (query === '') return await list.top(named, signal);
			const [files, folders] = await Promise.all([
				list.list.find(query, MOST_FILES, signal),
				GLOB_CHARACTERS.test(query)
					? Promise.resolve(null)
					: list.list.named('directory', `*${query}*`, MOST_FOLDERS, signal),
			]);
			if (signal.aborted || files.kind === 'error') return null;
			const matches: WorkbenchTerminalFileMatch[] = files.value.results.map(({ path }) => ({
				kind: 'file',
				path: mentionPath(path, list),
			}));
			if (folders !== null && folders.kind === 'ok') {
				for (const path of folders.value.paths) {
					matches.push({ kind: 'folder', path: mentionPath(path, list) });
				}
			}
			return matches.filter(({ path }) => path !== '');
		} finally {
			if (this.#lists.get(key) === made) {
				clearTimeout(list.linger);
				list.linger = setTimeout(() => {
					if (this.#lists.get(key) !== made) return;
					this.#lists.delete(key);
					list.close();
				}, LIST_LINGER_MS);
			}
		}
	}

	/** Lets every list go. */
	clear(): void {
		for (const made of this.#lists.values()) {
			made.then((list) => list?.close()).catch(() => undefined);
		}
		this.#lists.clear();
		this.#registry = null;
	}

	async #make(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
	): Promise<FinderList | null> {
		const hold = registry.hold(place.workspaceId, place.terminal);
		try {
			if (!hold.session.capabilities.has('files-search')) {
				hold.release();
				return null;
			}
			// The Server reads where the terminal stands while the session sends its root.
			const standing = place.terminalDirectory().catch(() => null);
			const snapshot = await readFileSnapshot(hold.session, new AbortController().signal);
			const root =
				(await standing) ?? (snapshot?.root.state === 'present' ? snapshot.root.path : null);
			if (snapshot === null || root === null) {
				hold.release();
				return null;
			}
			return new FinderList(hold, root, snapshot.rules);
		} catch {
			hold.release();
			return null;
		}
	}
}
