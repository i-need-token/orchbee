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

/**
 * Whether following a link would open a file, from what its places were stated as in the order
 * following it tries them, as `openTerminalFileLink` decides: the first file opens, and a folder
 * ends the lookup with nothing opened. A failure that leaves a place unknown leaves the answer
 * unknown, unless a later place is a file.
 */
function opensFile(items: readonly FileStatItem[]): boolean | null {
	let unknown = false;
	for (const item of items) {
		if (item.kind === 'entry') {
			if (item.entry.type === 'file') return true;
			if (item.entry.type === 'directory') return false;
		} else if (item.error.code === 'is-directory') {
			return false;
		} else if (!NO_FILE_CODES.has(item.error.code)) {
			unknown = true;
		}
	}
	return unknown ? null : false;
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
 * that a terminal shows a link only where following it opens a file. It states the places following
 * the link would try, in one request on the machine of the link's files, wherever they lie, and
 * grants none of them. An answer holds a little while, a file found longer than a path where none
 * is yet; a session it opened stays open a little after its last question. `clear` lets everything
 * go, and the probe asks again after it.
 */
export class TerminalFileLinkProbe {
	readonly #answers = new Map<string, { readonly file: boolean; readonly until: number }>();
	#registry: FileSessionRegistry | null = null;
	readonly #sessions = new Map<string, ProbeSession>();

	/** True for a file, false for a folder or no file; null where the probe cannot tell. */
	async probe(
		registry: FileSessionRegistry,
		place: TerminalFileLinkPlace,
		target: WorkbenchTerminalFileTarget,
		signal: AbortSignal,
	): Promise<boolean | null> {
		if (registry !== this.#registry) this.clear();
		this.#registry = registry;
		const answer = `${place.presentationId}\u0000${target.path}`;
		const known = this.#answers.get(answer);
		if (known !== undefined && known.until > Date.now()) return known.file;
		this.#answers.delete(answer);
		const key = place.terminal ?? place.workspaceId;
		let session = this.#sessions.get(key);
		if (session === undefined) {
			session = new ProbeSession(registry.hold(place.workspaceId, place.terminal));
			this.#sessions.set(key, session);
		}
		clearTimeout(session.linger);
		try {
			const file = await this.#look(session, place, target.path, signal);
			if (file === null || signal.aborted || this.#sessions.get(key) !== session) return null;
			this.#answers.set(answer, {
				file,
				until: Date.now() + (file ? FILE_FOUND_MS : NO_FILE_FOUND_MS),
			});
			for (const oldest of this.#answers.keys()) {
				if (this.#answers.size <= MOST_ANSWERS) break;
				this.#answers.delete(oldest);
			}
			return file;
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
	): Promise<boolean | null> {
		// The Server reads where the terminal stands while the session sends its root.
		const standing = isRelativeLinkPath(path)
			? place.terminalDirectory().catch(() => null)
			: Promise.resolve(null);
		const facts = session.facts ?? (await readFileSnapshot(session.session, signal));
		if (facts === null || signal.aborted) return null;
		const paths = await terminalLinkPaths(path, {
			home: () => session.home(),
			root: facts.root.state === 'present' ? facts.root.path : null,
			rules: facts.rules,
			standing,
		});
		if (signal.aborted) return null;
		// Following a link into a home folder nobody may ask for opens nothing.
		if (paths === null) return mayTellHome(session.session) ? null : false;
		if (paths.length === 0) return false;
		const stated = await session.session.tree.statTerminalLink(paths, signal);
		return stated.kind === 'error' ? null : opensFile(stated.value);
	}
}
