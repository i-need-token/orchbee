import type { FileList, FileListQuery, FileWorkspaceSession } from '../../file-session';
import { FILE_SEARCH_DEFAULT_EXCLUDES } from '../model';

/** One list of the root's files, as VS Code's `FileQueryCacheState` is one cache. */
interface QuickOpenListState {
	readonly list: FileList;
	readonly root: string;
	readonly session: FileWorkspaceSession;
	state: 'failed' | 'listing' | 'loaded';
	/** Aborts the query that makes the list, once the list is dropped. */
	readonly warming: AbortController;
}

/** The list Quick Open's queries go to, and whether it is made. */
export interface QuickOpenListTarget {
	readonly list: FileList;
	readonly loaded: boolean;
}

/**
 * The files VS Code's Quick Open searches under a root: those the default excludes and the ignore
 * files leave, following links, with `search.useParentIgnoreFiles` off as VS Code has it. The backend
 * then still reads the ignore files between the root and the top of the Git working tree that holds
 * it, as it does for every search.
 */
function listQuery(root: string): FileListQuery {
	return {
		excludes: FILE_SEARCH_DEFAULT_EXCLUDES,
		folders: [root],
		followSymlinks: true,
		includes: [],
		useIgnoreFiles: true,
		useParentIgnoreFiles: false,
	};
}

/**
 * One Workspace's Quick Open file lists, as VS Code keeps its file query caches. Each open makes a
 * new list of the root's files at once, while the list the last open made, of the same files, serves
 * until the new one is made and then goes; a list of other files goes at once. A list still being
 * made serves the next open as well, as VS Code's next cache does not load while one still does.
 * Lists stay once Quick Open closes, for the next open to use while it makes its own.
 */
export class QuickOpenFileLists {
	/** The newest first: at most the one being made and the one made before it. */
	#lists: QuickOpenListState[] = [];

	/** Makes the lists follow the root a Quick Open shows; null drops them. */
	follow(session: FileWorkspaceSession, root: string | null): void {
		const kept: QuickOpenListState[] = [];
		for (const each of this.#lists) {
			if (each.session === session && each.root === root && each.state !== 'failed') {
				kept.push(each);
			} else {
				close(each);
			}
		}
		this.#lists = kept;
		if (root === null || !session.capabilities.has('files-search')) return;
		if (kept.some((each) => each.state === 'listing')) return;
		const [previous, ...older] = kept;
		for (const each of older) close(each);
		const made = this.#make(session, root);
		this.#lists = previous === undefined ? [made] : [made, previous];
	}

	/** The newest list that is made, else the newest one, which makes itself as it answers. */
	target(): QuickOpenListTarget | null {
		const loaded = this.#lists.find((each) => each.state === 'loaded');
		if (loaded !== undefined) return { list: loaded.list, loaded: true };
		const newest = this.#lists[0];
		return newest === undefined ? null : { list: newest.list, loaded: false };
	}

	/** Drops every list, as when the Workspace goes. */
	close(): void {
		for (const each of this.#lists) close(each);
		this.#lists = [];
	}

	#make(session: FileWorkspaceSession, root: string): QuickOpenListState {
		const made: QuickOpenListState = {
			list: session.search.list(listQuery(root)),
			root,
			session,
			state: 'listing',
			warming: new AbortController(),
		};
		// The empty query only makes the list, as VS Code's cache loads with an empty pattern.
		void made.list.find('', 1, made.warming.signal).then((result) => {
			if (!this.#lists.includes(made)) return;
			if (result.kind === 'error') {
				made.state = 'failed';
				return;
			}
			made.state = 'loaded';
			for (const each of this.#lists) if (each !== made) close(each);
			this.#lists = [made];
		});
		return made;
	}
}

function close(state: QuickOpenListState): void {
	state.warming.abort();
	state.list.close();
}
