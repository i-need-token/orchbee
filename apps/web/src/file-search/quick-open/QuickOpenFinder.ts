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
import { findQuickOpenFiles } from './findQuickOpenFiles';
import { rankQuickOpenFiles } from './quick-open-picks';
import type { QuickOpenSource } from './quick-open-rows';
import type { QuickOpenFileLists } from './QuickOpenFileLists';
import { QuickOpenTypedPaths } from './QuickOpenTypedPaths';

/** A file as another surface lists it: its name, and where it lies under the root. */
export interface QuickOpenFoundFile {
	/** Its folder below the root, nothing at the root, and the whole folder outside it. */
	readonly folder: string;
	readonly name: string;
	/** Its folder and name together, the path a typed `/` finds it along. */
	readonly path: string;
	readonly resource: FileResource;
	/**
	 * Where it came from: the file search, a path typed, or the files known already, as those the
	 * overlay showed, which Quick Open's history lists. A typed path and a file known already may lie
	 * outside the root, so they open with a grant.
	 */
	readonly source: QuickOpenSource;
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

/** A text lists no history beside its files, so none of them stays out, as Quick Open's would. */
const NONE_EXCLUDED: ReadonlySet<string> = new Set();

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
 * root's files as an open of Quick Open does. It answers with the best files the list finds and the
 * file a typed path names, as Quick Open's file picks, without Quick Open's history or prefixes.
 */
export class QuickOpenFinder {
	/** Whether the lists follow the root, which the first text after each move makes them do. */
	#followed = false;
	readonly #options: QuickOpenFinderOptions;
	readonly #paths: QuickOpenTypedPaths;
	readonly #ready: Promise<void>;
	#resolveReady: () => void = () => undefined;
	#root: FileRoot | null = null;
	#rules: FilePathRules | null = null;
	readonly #unsubscribe: () => void;

	constructor(options: QuickOpenFinderOptions) {
		this.#options = options;
		this.#paths = new QuickOpenTypedPaths(options.hold.session);
		this.#ready = new Promise((resolve) => {
			this.#resolveReady = resolve;
		});
		this.#unsubscribe = options.hold.session.subscribe((event) => this.#follow(event));
	}

	/** Stops following the root and lets the file session go. */
	dispose(): void {
		this.#paths.dispose();
		this.#unsubscribe();
		this.#options.hold.release();
	}

	/**
	 * The files a text finds, the best first, at most `limit` of them. A path typed whole that names
	 * a file is the only one; a path typed below or past the root that names a file joins the files
	 * the list finds. The text is the file part alone, without the line typed after it.
	 */
	async find(text: string, limit: number, signal: AbortSignal): Promise<QuickOpenFound> {
		if (!(await this.#rooted(signal))) return NOTHING_FOUND;
		const rules = this.#rules;
		const root = this.#root?.state === 'present' ? this.#root.path : null;
		const { comparer, hold, lists } = this.#options;
		if (rules === null || !hold.session.capabilities.has('files-search')) return NOTHING_FOUND;
		const query = prepareFuzzyQuery(text, rules.separator);
		if (query.normalized === '') return NOTHING_FOUND;
		if (root !== null && !this.#followed) {
			lists.follow(hold.session, root);
			this.#followed = true;
		}
		const found = await findQuickOpenFiles(
			query,
			{ excluded: NONE_EXCLUDED, paths: this.#paths, root, rules, target: () => lists.target() },
			signal,
		);
		if (found === null) return NOTHING_FOUND;
		if (found.kind === 'typed') {
			return {
				files: [foundFile(found.resource, root, rules, 'typed')],
				kind: 'files',
				limited: false,
			};
		}
		const { candidates, searched } = found;
		// A list that went as the root moved found nothing; the move asks for the text again.
		if (searched.failure?.code === 'cancelled') return NOTHING_FOUND;
		if (searched.failure !== null) return { error: searched.failure, kind: 'failed' };
		const ranked = rankQuickOpenFiles(candidates, query, { comparer, root, rules });
		return {
			files: ranked
				.slice(0, limit)
				.map(({ resource, source }) => foundFile(resource, root, rules, source)),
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
		return resources.map((resource) => foundFile(resource, root, rules, 'history'));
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
	source: QuickOpenSource,
): QuickOpenFoundFile {
	const folder = describeFileFolder(resource.path, root, rules);
	const name = filePathName(resource.path, rules);
	let path = name;
	if (folder !== '') {
		path = folder.endsWith(rules.separator) ? folder + name : folder + rules.separator + name;
	}
	return { folder, name, path, resource, source };
}
