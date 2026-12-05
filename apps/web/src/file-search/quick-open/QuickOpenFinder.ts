import {
	filePathName,
	type FileError,
	type FilePathRules,
	type FileResource,
	type FileRoot,
	type FileRootEvent,
	type FileSessionHold,
} from '../../file-session';
import {
	describeFileFolder,
	prepareFuzzyQuery,
	sameFileRoot,
	type FuzzyItemComparer,
} from '../model';
import { rankQuickOpenFiles } from './quick-open-picks';
import type { QuickOpenFileLists } from './QuickOpenFileLists';
import { searchQuickOpenList } from './searchQuickOpenList';
import { waited } from './waited';

/** VS Code's file query delayer: how long typing pauses before a search while no list is made. */
const SEARCH_DELAY_MILLISECONDS = 200;

/** A file as another surface lists it: its name, and where it lies under the root. */
export interface QuickOpenFoundFile {
	/** Its folder below the root, nothing at the root, and the whole folder outside it. */
	readonly folder: string;
	readonly name: string;
	/** Its folder and name together, the path a typed `/` finds it along. */
	readonly path: string;
	readonly resource: FileResource;
}

/** What one text found: the best files, and whether more match than they; or why none. */
export type QuickOpenFound =
	| {
			readonly files: readonly QuickOpenFoundFile[];
			readonly kind: 'files';
			readonly limited: boolean;
	  }
	| { readonly error: FileError; readonly kind: 'failed' };

const NOTHING_FOUND: QuickOpenFound = Object.freeze({ files: [], kind: 'files', limited: false });

interface QuickOpenFinderOptions {
	readonly comparer: FuzzyItemComparer;
	/** The Workspace's file session, held until the finder goes. */
	readonly hold: FileSessionHold;
	readonly lists: QuickOpenFileLists;
	/** Says that the root moved, so what was found before may be gone. */
	readonly moved: () => void;
}

/**
 * Quick Open's file search for another surface, as Search's Files: it follows the Workspace's root,
 * and at the first text it finds, and again after each move of the root, makes a new list of the
 * root's files as an open of Quick Open does. It answers with the best files the list finds,
 * without Quick Open's history, typed paths or prefixes.
 */
export class QuickOpenFinder {
	/** Whether the lists follow the root, which the first text after each move makes them do. */
	#followed = false;
	readonly #options: QuickOpenFinderOptions;
	readonly #ready: Promise<void>;
	#resolveReady: () => void = () => undefined;
	#root: FileRoot | null = null;
	#rules: FilePathRules | null = null;
	readonly #unsubscribe: () => void;

	constructor(options: QuickOpenFinderOptions) {
		this.#options = options;
		this.#ready = new Promise((resolve) => {
			this.#resolveReady = resolve;
		});
		this.#unsubscribe = options.hold.session.subscribe((event) => this.#follow(event));
	}

	/** Stops following the root and lets the file session go. */
	dispose(): void {
		this.#unsubscribe();
		this.#options.hold.release();
	}

	/** The files a text finds, the best first, at most `limit` of them. */
	async find(text: string, limit: number, signal: AbortSignal): Promise<QuickOpenFound> {
		if (!(await this.#rooted(signal))) return NOTHING_FOUND;
		const rules = this.#rules;
		const root = this.#root?.state === 'present' ? this.#root.path : null;
		const { comparer, hold, lists } = this.#options;
		if (rules === null || root === null || !hold.session.capabilities.has('files-search')) {
			return NOTHING_FOUND;
		}
		const query = prepareFuzzyQuery(text.trim(), rules.separator);
		if (query.normalized === '') return NOTHING_FOUND;
		if (!this.#followed) {
			lists.follow(hold.session, root);
			this.#followed = true;
		}
		const target = lists.target();
		if (target === null) return NOTHING_FOUND;
		if (!target.loaded && !(await waited(SEARCH_DELAY_MILLISECONDS, signal))) return NOTHING_FOUND;
		const searched = await searchQuickOpenList(target, query, rules, signal);
		if (signal.aborted) return NOTHING_FOUND;
		// A list that went as the root moved found nothing; the move asks for the text again.
		if (searched.failure?.code === 'cancelled') return NOTHING_FOUND;
		if (searched.failure !== null) return { error: searched.failure, kind: 'failed' };
		const ranked = rankQuickOpenFiles(
			searched.resources.map((resource) => ({ resource, source: 'file' as const })),
			query,
			{ comparer, root, rules },
		);
		return {
			files: ranked.slice(0, limit).map(({ resource }) => foundFile(resource, root, rules)),
			kind: 'files',
			limited: ranked.length > limit || searched.limitHit || searched.truncated,
		};
	}

	/** Files already known, as those the overlay showed, named and placed under the root. */
	async describe(
		resources: readonly FileResource[],
		signal: AbortSignal,
	): Promise<readonly QuickOpenFoundFile[]> {
		if (!(await this.#rooted(signal))) return [];
		const rules = this.#rules;
		if (rules === null) return [];
		const root = this.#root?.state === 'present' ? this.#root.path : null;
		return resources.map((resource) => foundFile(resource, root, rules));
	}

	/** Waits for the root the session reports first; false once the signal aborts. */
	async #rooted(signal: AbortSignal): Promise<boolean> {
		if (this.#rules !== null) return true;
		if (signal.aborted) return false;
		let stop: () => void = () => undefined;
		const aborted = new Promise<false>((resolve) => {
			const onAbort = (): void => resolve(false);
			signal.addEventListener('abort', onAbort, { once: true });
			stop = () => signal.removeEventListener('abort', onAbort);
		});
		try {
			return await Promise.race([this.#ready.then(() => true), aborted]);
		} finally {
			stop();
		}
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		if (event.kind === 'snapshot') {
			const first = this.#rules === null;
			this.#rules = event.rules;
			if (first || !sameFileRoot(this.#root, event.root)) this.#moveTo(event.root, first);
			return;
		}
		if (event.root !== null && this.#rules !== null && !sameFileRoot(this.#root, event.root)) {
			this.#moveTo(event.root, false);
		}
	}

	#moveTo(root: FileRoot, first: boolean): void {
		this.#root = root;
		this.#followed = false;
		this.#resolveReady();
		if (!first) this.#options.moved();
	}
}

function foundFile(
	resource: FileResource,
	root: string | null,
	rules: FilePathRules,
): QuickOpenFoundFile {
	const folder = describeFileFolder(resource.path, root, rules);
	const name = filePathName(resource.path, rules);
	let path = name;
	if (folder !== '') {
		path = folder.endsWith(rules.separator) ? folder + name : folder + rules.separator + name;
	}
	return { folder, name, path, resource };
}
