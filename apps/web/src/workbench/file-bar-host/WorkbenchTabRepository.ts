import type { ActionResult } from '@orchbee/actions';

import type { FileBarModule } from '../../file-bar';
import type {
	FileOverlayFileGit,
	FileOverlayGitReader,
	FileOverlayListChanges,
} from '../../file-overlay';
import type { FileResource, FileSessionRegistry, FileWorkspaceSession } from '../../file-session';
import type { StandingTerminal } from './standingTerminals';
import { terminalFurtherIn } from './terminalFurtherIn';
import { terminalsNear } from './terminalsNear';

/** How long the sessions at hand have to show the repository before others are looked for. */
const NEAR_AFTER_MS = 500;

/**
 * How long a session has to find its repositories once it answers: a session that was just opened
 * tells of none at first, and never says that it has looked everywhere.
 */
const FOUND_WITHIN_MS = 5000;

const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

type SessionChanges = ReturnType<FileBarModule['overlayChanges']>;

/** What is looked for: a repository, by its top folder, or the innermost one around a file. */
export type WorkbenchTabRepositorySubject = FileResource | string;

/** Where the sessions of one Workspace are found. */
export interface WorkbenchTabRepositoryPlace {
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
	readonly session: FileWorkspaceSession;
	/** Its terminal; null for the Workspace's own session. */
	readonly terminal: string | null;
}

/** The terminals that stand near the repository, each to be asked. */
interface NearTerminals {
	/** Whether more are still looked for. */
	readonly looking: boolean;
	/** The repository they were last looked for. */
	readonly repository: string;
	readonly terminals: readonly string[];
}

/**
 * The Git of a repository that tabs of one Workspace list or show a file of, whichever terminal the
 * File Bar follows. While anything follows it, it goes through one session that shows the repository:
 * the Workspace's own where that does, or else that of a terminal, first one a tab was opened through
 * or the File Bar follows, then one that stands near the repository. That session stays open
 * meanwhile, and once it shows the repository no more, as after its terminal closed or went
 * elsewhere, another is looked for. The repository is gone once none of them shows it, until one does.
 *
 * Around a file the innermost repository counts that any session asked tells of. A session tells of
 * none inside a repository it shows, so the others at hand are asked all the same.
 */
export class WorkbenchTabRepository implements FileOverlayFileGit, FileOverlayListChanges {
	/** The sessions asked, by their terminals; without the ones left once another was found. */
	readonly #asked = new Map<string | null, AskedSession>();
	/** Whether the sessions at hand had their time, so that terminals near the repository are next. */
	#due = false;
	#found: AskedSession | null = null;
	#giveUp: ReturnType<typeof setTimeout> | undefined;
	readonly #listeners = new Set<() => void>();
	/** The machine the repository is on; undefined for the Workspace's. */
	readonly #machine: string | undefined;
	#near: NearTerminals | null = null;
	/** The terminals that its tabs were opened through. */
	readonly #opened = new Set<string>();
	readonly #place: WorkbenchTabRepositoryPlace;
	#reader: FileOverlayGitReader = { gone: false, terminal: undefined };
	/** Sessions are being asked, whose answers are looked at together. */
	#reviewing = false;
	/** Makes the terminals near the repository due. */
	#search: ReturnType<typeof setTimeout> | undefined;
	readonly #subject: WorkbenchTabRepositorySubject;
	#unfollow: (() => void) | null = null;
	/** How many answers are missing: one for each session that told nothing yet, and one for the search. */
	#waiting = 0;

	constructor(
		place: WorkbenchTabRepositoryPlace,
		machine: string | undefined,
		subject: WorkbenchTabRepositorySubject,
	) {
		this.#machine = machine;
		this.#place = place;
		this.#subject = subject;
	}

	/** Whether anything follows it now. */
	get followed(): boolean {
		return this.#listeners.size > 0;
	}

	/** Notes a terminal that a tab of the repository was opened through. */
	openedThrough(terminal: string): void {
		this.#opened.add(terminal);
	}

	/** Looks whether the session found still shows the repository, and asks others that may. */
	look(): void {
		if (this.#unfollow === null || this.#reviewing) return;
		if (this.#found !== null && !this.#shows(this.#found)) {
			this.#found = null;
			this.#startSearch();
		}
		if (this.#isSettled()) return;
		const asked = this.#askAtHand();
		const standing = asked.filter((each) => this.#stands(each));
		if (this.#found === null || !standing.includes(this.#found)) {
			this.#found = standing[0] ?? null;
			if (this.#found !== null) this.#take(this.#found);
		}
		if (this.#isSettled()) return;
		this.#lookNear();
		const silent = asked.filter((each) => this.#told(each) === undefined).length;
		const waiting = silent + ((this.#near?.looking ?? true) ? 1 : 0);
		if (waiting === this.#waiting) return;
		this.#waiting = waiting;
		clearTimeout(this.#giveUp);
		if (waiting === 0) this.#giveUp = setTimeout(() => this.#stopWaiting(), FOUND_WITHIN_MS);
	}

	change(
		...file: Parameters<FileOverlayFileGit['change']>
	): ReturnType<FileOverlayFileGit['change']> {
		return this.#found?.changes.change(...file) ?? null;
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

	file(...file: Parameters<FileOverlayFileGit['file']>): ReturnType<FileOverlayFileGit['file']> {
		return this.#found?.changes.file(...file) ?? null;
	}

	group(
		...group: Parameters<FileOverlayListChanges['group']>
	): ReturnType<FileOverlayListChanges['group']> {
		return this.#found?.changes.group(...group) ?? null;
	}

	isLink(...file: Parameters<FileOverlayFileGit['isLink']>): Promise<boolean> {
		return this.#found?.changes.isLink(...file) ?? Promise.resolve(false);
	}

	place(): ReturnType<FileOverlayListChanges['place']> {
		return this.#found?.changes.place() ?? null;
	}

	quickDiff(
		...file: Parameters<FileOverlayFileGit['quickDiff']>
	): ReturnType<FileOverlayFileGit['quickDiff']> {
		return this.#found?.changes.quickDiff(...file) ?? null;
	}

	reader(): FileOverlayGitReader {
		return this.#reader;
	}

	/** The session found; null while there is none. */
	readonly session = (): FileWorkspaceSession | null => this.#found?.session ?? null;

	stage(...change: Parameters<FileOverlayFileGit['stage']>): Promise<ActionResult<void>> {
		return this.#found?.changes.stage(...change) ?? Promise.resolve(UNCHANGED);
	}

	stageText(...text: Parameters<FileOverlayFileGit['stageText']>): Promise<ActionResult<void>> {
		return this.#found?.changes.stageText(...text) ?? Promise.resolve(UNCHANGED);
	}

	stash(
		...stash: Parameters<FileOverlayListChanges['stash']>
	): ReturnType<FileOverlayListChanges['stash']> {
		return this.#found?.changes.stash(...stash) ?? null;
	}

	unstage(...change: Parameters<FileOverlayFileGit['unstage']>): Promise<ActionResult<void>> {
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
				if (!this.followed) this.#end();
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
			...(this.#near?.terminals ?? []),
		].filter(
			(terminal) => terminal !== null && sessions.has(terminal) && machineOf(terminal) === machine,
		);
		return new Set(machineOf(workspaceId) === machine ? [null, ...terminals] : terminals);
	}

	/** Whether no other session is needed: the one found shows the very repository a list names. */
	#isSettled(): boolean {
		return this.#found !== null && typeof this.#subject === 'string';
	}

	/** Asks each session at hand, and leaves those that no longer are. */
	#askAtHand(): readonly AskedSession[] {
		this.#reviewing = true;
		const terminals = this.#terminals();
		for (const terminal of this.#asked.keys()) {
			if (!terminals.has(terminal)) this.#leave(terminal);
		}
		for (const terminal of terminals) if (!this.#asked.has(terminal)) this.#ask(terminal);
		this.#reviewing = false;
		return [...terminals].flatMap((terminal) => this.#asked.get(terminal) ?? []);
	}

	#leave(terminal: string | null): void {
		const asked = this.#asked.get(terminal);
		this.#asked.delete(terminal);
		asked?.leave();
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
		this.#asked.set(terminal, { changes, leave, session: hold.session, terminal });
	}

	/** What a session asked tells of the repository; undefined until its Git has told. */
	#told({ changes }: AskedSession): ReturnType<SessionChanges['around']> {
		if (typeof this.#subject !== 'string') return changes.around(this.#subject);
		const shown = changes.shows(this.#subject);
		return shown === null ? undefined : { repository: this.#subject, shown };
	}

	/** Where the repository is: around a file, the innermost one told of; null while none is. */
	#repository(): string | null {
		if (typeof this.#subject === 'string') return this.#subject;
		const told = [...this.#asked.values()].flatMap((each) => this.#told(each)?.repository ?? []);
		return told.reduce<string | null>(
			(inner, each) => (inner !== null && inner.length >= each.length ? inner : each),
			null,
		);
	}

	/** Whether a session asked can still be, and shows the repository it tells of. */
	#shows(asked: AskedSession): boolean {
		return this.#terminals().has(asked.terminal) && this.#told(asked)?.shown === true;
	}

	/** Whether a session asked shows the repository, and none tells of one further in. */
	#stands(asked: AskedSession): boolean {
		return this.#shows(asked) && this.#told(asked)?.repository === this.#repository();
	}

	#take(found: AskedSession): void {
		if (this.#isSettled()) {
			this.#stopSearch();
			for (const [terminal, asked] of this.#asked) {
				if (asked !== found) this.#leave(terminal);
			}
		}
		this.#tell({ gone: false, terminal: found.terminal });
	}

	/** Every session asked had its time to tell of the repository. */
	#stopWaiting(): void {
		if (this.#found === null) {
			this.#tell({ gone: true, terminal: this.#reader.terminal });
			return;
		}
		// The terminals near it know of none further in.
		if (this.#near !== null) this.#near = { ...this.#near, terminals: [] };
		this.look();
	}

	/** Lets the sessions at hand show the repository before terminals near it are looked for. */
	#startSearch(): void {
		this.#stopSearch();
		this.#search = setTimeout(() => {
			this.#due = true;
			this.look();
		}, NEAR_AFTER_MS);
	}

	#stopSearch(): void {
		clearTimeout(this.#giveUp);
		clearTimeout(this.#search);
		this.#due = false;
		this.#near = null;
		this.#waiting = 0;
	}

	/** Looks for terminals near the repository, once that is due and known where it is. */
	#lookNear(): void {
		const repository = this.#repository();
		if (!this.#due || repository === null || this.#near?.repository === repository) return;
		// The ones found before may be what tells of this repository.
		const known = this.#near?.terminals ?? [];
		const near: NearTerminals = { looking: true, repository, terminals: known };
		this.#near = near;
		void this.#terminalsNear(repository).then((terminals) => {
			if (this.#near !== near) return;
			this.#near = { looking: false, repository, terminals: [...known, ...terminals] };
			this.look();
		});
	}

	async #terminalsNear(repository: string): Promise<readonly string[]> {
		const { machineOf, sessions, terminalsOn, workspaceId } = this.#place;
		if (!sessions.capabilities.has('files-terminal')) return [];
		const standing = await terminalsOn(workspaceId, this.#machine ?? machineOf(workspaceId));
		const near = this.#found === null ? terminalsNear(standing, repository) : [];
		if (typeof this.#subject === 'string') return near;
		const furtherIn = terminalFurtherIn(standing, this.#subject.path, repository);
		return furtherIn === null ? near : [...near, furtherIn];
	}

	#end(): void {
		this.#unfollow?.();
		this.#unfollow = null;
		this.#stopSearch();
		this.#found = null;
		for (const terminal of this.#asked.keys()) this.#leave(terminal);
	}

	#tell(reader: FileOverlayGitReader): void {
		this.#reader = reader;
		this.#notify();
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
