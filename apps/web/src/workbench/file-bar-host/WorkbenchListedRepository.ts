import type { ActionResult } from '@orchbee/actions';

import type { FileBarModule } from '../../file-bar';
import type { FileOverlayListChanges, FileOverlayListReader } from '../../file-overlay';
import type { FileSessionRegistry, FileWorkspaceSession } from '../../file-session';
import type { StandingTerminal } from './standingTerminals';
import { terminalsNear } from './terminalsNear';

/** How long the sessions at hand have to show the repository before others are looked for. */
const NEAR_AFTER_MS = 1000;

/**
 * How long a session has to find its repositories once it answers: a session that was just opened
 * tells of none at first, and never says that it has looked everywhere.
 */
const FOUND_WITHIN_MS = 5000;

const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

type SessionChanges = ReturnType<FileBarModule['overlayChanges']>;

/** Where the sessions of one Workspace are found. */
export interface WorkbenchListedRepositoryPlace {
	readonly changesOf: (session: FileWorkspaceSession) => SessionChanges;
	/** The terminal whose files the File Bar shows, by its Presentation; null for the Workspace's own. */
	readonly followed: () => string | null;
	/** The machine that holds the Workspace's files, by its id, or that runs a terminal. */
	readonly machineOf: (id: string) => string;
	readonly sessions: FileSessionRegistry;
	/** The Workspace's terminals on a machine, with the folders they stand in. */
	readonly terminalsOn: (
		workspaceId: string,
		machine: string,
	) => Promise<readonly StandingTerminal[]>;
	readonly workspaceId: string;
}

/** A session asked for the repository, which stays open until it is left. */
interface AskedSession {
	readonly changes: SessionChanges;
	readonly leave: () => void;
	/** Its terminal; null for the Workspace's own session. */
	readonly terminal: string | null;
}

/**
 * The changes of a repository that tabs of one Workspace list, whichever terminal the File Bar
 * follows. While anything follows them they are read through one session that shows the repository:
 * the Workspace's own where that does, or else that of a terminal, first one a tab was opened
 * through or the File Bar follows, then one that stands near the repository. That session stays open
 * meanwhile, and once it shows the repository no more, as after its terminal closed or went
 * elsewhere, another is looked for. The repository is gone once none of them shows it, until one does.
 */
export class WorkbenchListedRepository implements FileOverlayListChanges {
	/** The sessions asked, by their terminals; only the one found while there is one. */
	readonly #asked = new Map<string | null, AskedSession>();
	#found: AskedSession | null = null;
	#giveUp: ReturnType<typeof setTimeout> | undefined;
	readonly #listeners = new Set<() => void>();
	/** The machine the repository is on; undefined for the Workspace's. */
	readonly #machine: string | undefined;
	/** The terminals that stand near the repository; null until they are found. */
	#near: readonly string[] | null = null;
	/** The terminals that tabs which list the repository were opened through. */
	readonly #opened = new Set<string>();
	readonly #place: WorkbenchListedRepositoryPlace;
	#reader: FileOverlayListReader = { gone: false, terminal: undefined };
	readonly #repository: string;
	/** Sessions are being asked, whose answers are looked at together. */
	#reviewing = false;
	/** Ends the search for terminals near the repository. */
	#search = new AbortController();
	#unfollow: (() => void) | null = null;
	/** How many answers are missing: one for each session that told nothing yet, and one for the search. */
	#waiting = 0;

	constructor(
		place: WorkbenchListedRepositoryPlace,
		machine: string | undefined,
		repository: string,
	) {
		this.#machine = machine;
		this.#place = place;
		this.#repository = repository;
	}

	/** Notes a terminal that a tab listing the repository was opened through. */
	openedThrough(terminal: string): void {
		this.#opened.add(terminal);
	}

	/** Looks whether the session found still shows the repository, and asks others where it does not. */
	look(): void {
		if (this.#unfollow === null || this.#reviewing) return;
		if (this.#found !== null) {
			if (this.#stands(this.#found)) return;
			this.#found = null;
			this.#startSearch();
		}
		this.#reviewing = true;
		const terminals = this.#terminals();
		for (const [terminal, asked] of this.#asked) {
			if (terminals.has(terminal)) continue;
			this.#asked.delete(terminal);
			asked.leave();
		}
		for (const terminal of terminals) if (!this.#asked.has(terminal)) this.#ask(terminal);
		this.#reviewing = false;
		const asked = [...terminals].flatMap((terminal) => this.#asked.get(terminal) ?? []);
		const found = asked.find((each) => this.#stands(each));
		if (found !== undefined) {
			this.#take(found);
			return;
		}
		const silent = asked.filter(({ changes }) => changes.shows(this.#repository) === null).length;
		const waiting = silent + (this.#near === null ? 1 : 0);
		if (waiting === this.#waiting) return;
		this.#waiting = waiting;
		clearTimeout(this.#giveUp);
		if (waiting > 0) return;
		this.#giveUp = setTimeout(() => {
			this.#tell({ gone: true, terminal: this.#reader.terminal });
		}, FOUND_WITHIN_MS);
	}

	changeStash(
		...change: Parameters<FileOverlayListChanges['changeStash']>
	): Promise<ActionResult<void>> {
		return this.#found?.changes.changeStash(...change) ?? Promise.resolve(UNCHANGED);
	}

	commit(
		...commit: Parameters<FileOverlayListChanges['commit']>
	): ReturnType<FileOverlayListChanges['commit']> {
		return this.#found?.changes.commit(...commit) ?? null;
	}

	group(
		...group: Parameters<FileOverlayListChanges['group']>
	): ReturnType<FileOverlayListChanges['group']> {
		return this.#found?.changes.group(...group) ?? null;
	}

	place(): ReturnType<FileOverlayListChanges['place']> {
		return this.#found?.changes.place() ?? null;
	}

	reader(): FileOverlayListReader {
		return this.#reader;
	}

	stage(...change: Parameters<FileOverlayListChanges['stage']>): Promise<ActionResult<void>> {
		return this.#found?.changes.stage(...change) ?? Promise.resolve(UNCHANGED);
	}

	stash(
		...stash: Parameters<FileOverlayListChanges['stash']>
	): ReturnType<FileOverlayListChanges['stash']> {
		return this.#found?.changes.stash(...stash) ?? null;
	}

	unstage(...change: Parameters<FileOverlayListChanges['unstage']>): Promise<ActionResult<void>> {
		return this.#found?.changes.unstage(...change) ?? Promise.resolve(UNCHANGED);
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		if (this.#unfollow === null) {
			this.#unfollow = this.#place.sessions.subscribe(() => this.look());
			this.#startSearch();
			this.look();
		}
		return () => {
			if (!this.#listeners.delete(listener)) return;
			// What shows next may follow it in the same turn, which keeps the session found.
			setTimeout(() => {
				if (this.#listeners.size === 0) this.#end();
			}, 0);
		};
	};

	/** The terminals whose sessions to ask, the one to take first first; null for the Workspace's own. */
	#terminals(): ReadonlySet<string | null> {
		const { followed, machineOf, sessions, workspaceId } = this.#place;
		const machine = this.#machine ?? machineOf(workspaceId);
		const terminals = [
			this.#reader.terminal ?? null,
			...this.#opened,
			followed(),
			...(this.#near ?? []),
		].filter(
			(terminal) => terminal !== null && sessions.has(terminal) && machineOf(terminal) === machine,
		);
		return new Set(machineOf(workspaceId) === machine ? [null, ...terminals] : terminals);
	}

	#ask(terminal: string | null): void {
		const { changesOf, sessions, workspaceId } = this.#place;
		const hold = sessions.hold(workspaceId, terminal);
		const changes = changesOf(hold.session);
		const stop = changes.subscribe(() => {
			this.look();
			if (this.#found?.changes === changes) this.#notify();
		});
		const leave = (): void => {
			stop();
			hold.release();
		};
		this.#asked.set(terminal, { changes, leave, terminal });
	}

	/** Whether a session asked can still be, and shows the repository. */
	#stands({ changes, terminal }: AskedSession): boolean {
		return this.#terminals().has(terminal) && changes.shows(this.#repository) === true;
	}

	#take(found: AskedSession): void {
		this.#found = found;
		this.#stopSearch();
		for (const [terminal, asked] of this.#asked) {
			if (asked === found) continue;
			this.#asked.delete(terminal);
			asked.leave();
		}
		this.#tell({ gone: false, terminal: found.terminal });
	}

	/** Looks for terminals near the repository in a while, unless a session at hand shows it first. */
	#startSearch(): void {
		this.#stopSearch();
		const search = new AbortController();
		this.#search = search;
		setTimeout(() => {
			if (search.signal.aborted) return;
			void this.#findNear().then((near) => {
				if (search.signal.aborted) return;
				this.#near = near;
				this.look();
			});
		}, NEAR_AFTER_MS);
	}

	#stopSearch(): void {
		this.#search.abort();
		clearTimeout(this.#giveUp);
		this.#near = null;
		this.#waiting = 0;
	}

	async #findNear(): Promise<readonly string[]> {
		const { machineOf, sessions, terminalsOn, workspaceId } = this.#place;
		if (!sessions.capabilities.has('files-terminal')) return [];
		const machine = this.#machine ?? machineOf(workspaceId);
		return terminalsNear(await terminalsOn(workspaceId, machine), this.#repository);
	}

	#end(): void {
		this.#unfollow?.();
		this.#unfollow = null;
		this.#stopSearch();
		this.#found = null;
		for (const asked of this.#asked.values()) asked.leave();
		this.#asked.clear();
	}

	#tell(reader: FileOverlayListReader): void {
		this.#reader = reader;
		this.#notify();
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
