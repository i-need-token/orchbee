import {
	readFileSnapshot,
	relativeFilePath,
	type FileList,
	type FilePathRules,
	type FileSessionHold,
	type FileSessionRegistry,
} from '../../file-session';
import { FILE_SEARCH_DEFAULT_EXCLUDES } from '../../file-search';
import type { WorkbenchTerminalFileMatch } from '../types/workbench-terminal-surface';
import type { TerminalFileLinkPlace } from './TerminalFileLinkProbe';

/** How many files one look gives, and how many folders, as a mention's menu lists them. */
const MOST_FILES = 20;
const MOST_FOLDERS = 6;
/**
 * How long the files a finder listed stay after its last question, so that the next `@` the person
 * types takes one request rather than a walk of the folder.
 */
const LIST_LINGER_MS = 60_000;
/** What a glob takes as more than a name's own letters. */
const GLOB_CHARACTERS = /[*?[\]{}!]/u;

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
 * folders whose names hold what was typed. The list is made once, on the machine of the terminal's
 * files, and answers every later look while it stays, a little after the last one. `clear` lets
 * everything go.
 */
export class TerminalFileFinder {
	#registry: FileSessionRegistry | null = null;
	readonly #lists = new Map<string, Promise<FinderList | null>>();

	/** The best matches for `query`, paths below where the terminal stands; null where none can be listed. */
	async find(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		query: string,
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
			const [files, folders] = await Promise.all([
				list.list.find(query, MOST_FILES, signal),
				query === '' || GLOB_CHARACTERS.test(query)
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
