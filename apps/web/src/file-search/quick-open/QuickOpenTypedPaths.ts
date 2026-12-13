import {
	filePathKey,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
} from '../../file-session';
import { resolveQuickOpenPath, type FuzzyQuery, type QuickOpenTypedPath } from '../model';

/**
 * The paths typed in Quick Open of one Workspace's file session, as VS Code takes them: a query
 * with a path separator names the file at that path on the Workspace's machine, typed whole or
 * below the root, a leading `~` standing for the machine's home directory, which is asked for
 * once. The file is stated alone.
 */
export class QuickOpenTypedPaths {
	readonly #ended = new AbortController();
	/** The home directory of the Workspace's machine, once a typed `~` needs it. */
	#home: Promise<string | null> | null = null;
	readonly #session: FileWorkspaceSession;

	constructor(session: FileWorkspaceSession) {
		this.#session = session;
	}

	/** Stops asking for the home directory. */
	dispose(): void {
		this.#ended.abort();
	}

	/** The path a query names, in the machine's own form; null for one that names none. */
	async resolve(
		query: FuzzyQuery,
		rules: FilePathRules,
		root: string | null,
	): Promise<QuickOpenTypedPath | null> {
		if (!query.containsPathSeparator) return null;
		return resolveQuickOpenPath(await this.#untildify(query.original), rules, root);
	}

	/** The file a typed path names, stated alone; null where it names no file. */
	async stat(
		path: string,
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<FileResource | null> {
		const result = await this.#session.search.statTyped(path, signal);
		if (result.kind === 'error') return null;
		const item = result.value;
		if (item.kind !== 'entry' || item.entry.type !== 'file') return null;
		return { key: filePathKey(item.path, rules), path: item.path };
	}

	/** A typed path with the home directory in place of a leading `~`, as VS Code takes one. */
	async #untildify(typed: string): Promise<string> {
		if (!/^~[/\\]/u.test(typed)) return typed;
		this.#home ??= this.#findHome();
		const home = await this.#home;
		return home === null ? typed : home + typed.slice(1);
	}

	async #findHome(): Promise<string | null> {
		const session = this.#session;
		if (!session.capabilities.has('files-edit')) return null;
		const opened = await session.pickers.open(this.#ended.signal);
		if (opened.kind === 'error') return null;
		opened.value.close();
		return opened.value.home;
	}
}
