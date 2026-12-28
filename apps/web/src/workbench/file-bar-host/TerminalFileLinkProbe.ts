import {
	readFileSnapshot,
	type FilePathRules,
	type FileRoot,
	type FileSessionHold,
	type FileSessionRegistry,
	type FileStatItem,
	type FileWorkspaceSession,
} from '../../file-session';
import type { WorkbenchTerminalFileTarget } from '../types/workbench-terminal-surface';
import {
	isRelativeLinkPath,
	machineHome,
	mayTellHome,
	terminalLinkPaths,
} from './terminal-link-paths';

/** How long an answer holds: a file found, and a folder or nothing, which a program may yet write. */
const FILE_FOUND_MS = 15_000;
const NO_FILE_FOUND_MS = 3_000;
/** How many links' answers the probe keeps, the oldest going first. */
const MOST_ANSWERS = 256;
/**
 * How long a session the probe opened stays open after its last question, so that the next link
 * the pointer rests on takes one request rather than a session's start.
 */
const SESSION_LINGER_MS = 30_000;
/** Failures that say no file is at a place, as `not-found` does. */
const NO_FILE_CODES: ReadonlySet<string> = new Set([
	'invalid-name',
	'not-directory',
	'not-found',
	'unrepresentable-name',
	'unsupported-location',
]);

/** The terminal that shows a link, and the files its links name. */
export interface TerminalFileLinkPlace {
	/** The terminal's Presentation, which keeps its answers apart from another terminal's. */
	readonly presentationId: string;
	/**
	 * The terminal, by its Presentation, whose own files the link names, where it runs on another
	 * machine than its Workspace's; null where the link names the Workspace's.
	 */
	readonly terminal: string | null;
	/** Where the terminal stands now; null without an answer. */
	readonly terminalDirectory: () => Promise<string | null>;
	/** The Workspace whose terminal shows the link. */
	readonly workspaceId: string;
}

/** What following a link comes to. */
interface LinkEnd {
	/** True for a file, which opens, false for a folder or nothing; null where it cannot be told. */
	readonly file: boolean | null;
	/**
	 * The whole path, as the machine writes it, of the file or the folder, or of what a path written
	 * whole names where neither is there; null where it cannot be told.
	 */
	readonly path: string | null;
}

const UNKNOWN: LinkEnd = { file: null, path: null };
const NOTHING: LinkEnd = { file: false, path: null };

/**
 * What following a link comes to, from what its places were stated as in the order following it
 * tries them, as `openTerminalFileLink` decides: the first file opens, and a folder ends the lookup
 * with nothing opened. A failure that leaves a place unknown leaves the answer unknown, unless a
 * later place is a file.
 */
function linkEnd(items: readonly FileStatItem[]): LinkEnd {
	let end = NOTHING;
	for (const item of items) {
		const { path } = item;
		if (item.kind === 'entry') {
			if (item.entry.type === 'file') return { file: true, path };
			if (item.entry.type === 'directory') return { file: false, path };
		} else if (item.error.code === 'is-directory') {
			return { file: false, path };
		} else if (!NO_FILE_CODES.has(item.error.code)) {
			end = UNKNOWN;
		}
	}
	return end;
}

/** A session the probe holds, with the root and path rules its root stream last sent. */
class ProbeSession {
	facts: { readonly root: FileRoot; readonly rules: FilePathRules } | null = null;
	/** Lets the session go once the probe has asked nothing of it for a while. */
	linger: ReturnType<typeof setTimeout> | undefined;
	readonly #closed = new AbortController();
	readonly #hold: FileSessionHold;
	#home: Promise<string | null> | undefined;
	readonly #stop: () => void;

	constructor(hold: FileSessionHold) {
		this.#hold = hold;
		// Following the root stream keeps it open, so a later question needs no snapshot.
		this.#stop = hold.session.subscribe((event) => {
			if (event.kind === 'snapshot') {
				this.facts = { root: event.root, rules: event.rules };
			} else if (event.kind === 'update' && event.root !== null && this.facts !== null) {
				this.facts = { root: event.root, rules: this.facts.rules };
			}
		});
	}

	get session(): FileWorkspaceSession {
		return this.#hold.session;
	}

	/** The machine's home folder, asked once while the session stays open. */
	home(): Promise<string | null> {
		this.#home ??= machineHome(this.#hold.session, this.#closed.signal);
		return this.#home;
	}

	close(): void {
		clearTimeout(this.linger);
		this.#closed.abort();
		this.#stop();
		this.#hold.release();
	}
}

/**
 * Whether the file a terminal file link names exists, asked while the pointer rests on the link so
 * that a terminal shows a link only where following it opens a file, and where that file is, for a
 * copy of its path and for a look into it. It states the places following the link would try, in one
 * request on the machine of the link's files, wherever they lie, and grants none of them. An answer
 * holds a little while, a file found longer than a path where none is yet; a session it opened stays
 * open a little after its last question. `clear` lets everything go, and the probe asks again after
 * it.
 */
export class TerminalFileLinkProbe {
	readonly #answers = new Map<string, { readonly end: LinkEnd; readonly until: number }>();
	#registry: FileSessionRegistry | null = null;
	readonly #sessions = new Map<string, ProbeSession>();

	/** True for a file, false for a folder or no file; null where the probe cannot tell. */
	async probe(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	): Promise<boolean | null> {
		return (await this.#endOf(registry, place, target, signal)).file;
	}

	/** The whole path of the file following the link opens; null for a folder, nothing or no answer. */
	async file(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	): Promise<string | null> {
		const { file, path } = await this.#endOf(registry, place, target, signal);
		return file === true ? path : null;
	}

	/** The whole path of what following the link comes to, as `LinkEnd` tells it. */
	async wholePath(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	): Promise<string | null> {
		return (await this.#endOf(registry, place, target, signal)).path;
	}

	async #endOf(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	): Promise<LinkEnd> {
		if (registry !== this.#registry) this.clear();
		this.#registry = registry;
		const answer = `${place.presentationId}\u0000${target.path}`;
		const known = this.#answers.get(answer);
		if (known !== undefined && known.until > Date.now()) return known.end;
		this.#answers.delete(answer);
		const key = place.terminal ?? place.workspaceId;
		let session = this.#sessions.get(key);
		if (session === undefined) {
			session = new ProbeSession(registry.hold(place.workspaceId, place.terminal));
			this.#sessions.set(key, session);
		}
		clearTimeout(session.linger);
		try {
			const end = await this.#look(session, place, target.path, signal);
			if (signal.aborted || this.#sessions.get(key) !== session) return UNKNOWN;
			if (end.file === null) return end;
			this.#answers.set(answer, {
				end,
				until: Date.now() + (end.file ? FILE_FOUND_MS : NO_FILE_FOUND_MS),
			});
			for (const oldest of this.#answers.keys()) {
				if (this.#answers.size <= MOST_ANSWERS) break;
				this.#answers.delete(oldest);
			}
			return end;
		} finally {
			if (this.#sessions.get(key) === session) {
				clearTimeout(session.linger);
				session.linger = setTimeout(() => {
					if (this.#sessions.get(key) !== session) return;
					this.#sessions.delete(key);
					session.close();
				}, SESSION_LINGER_MS);
			}
		}
	}

	/** Lets every session and answer go. */
	clear(): void {
		for (const session of this.#sessions.values()) session.close();
		this.#sessions.clear();
		this.#answers.clear();
		this.#registry = null;
	}

	async #look(
		session: ProbeSession,
		place: TerminalFileLinkPlace,
		path: string,
		signal: AbortSignal,
	): Promise<LinkEnd> {
		const relative = isRelativeLinkPath(path);
		// The Server reads where the terminal stands while the session sends its root.
		const standing = relative ? place.terminalDirectory().catch(() => null) : Promise.resolve(null);
		const facts = session.facts ?? (await readFileSnapshot(session.session, signal));
		if (facts === null || signal.aborted) return UNKNOWN;
		const paths = await terminalLinkPaths(path, {
			home: () => session.home(),
			root: facts.root.state === 'present' ? facts.root.path : null,
			rules: facts.rules,
			standing,
		});
		if (signal.aborted) return UNKNOWN;
		// Following a link into a home folder nobody may ask for opens nothing.
		if (paths === null) return mayTellHome(session.session) ? UNKNOWN : NOTHING;
		if (paths.length === 0) return NOTHING;
		const stated = await session.session.tree.statTerminalLink(paths, signal);
		const end = stated.kind === 'error' ? UNKNOWN : linkEnd(stated.value);
		// A path written whole names one place, whether or not something is there.
		return end.path !== null || relative ? end : { file: end.file, path: paths[0] ?? null };
	}
}
