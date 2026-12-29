import type { IntlShape } from '@orchbee/i18n';

import { ExplorerPlaces, type ExplorerPlace } from '../file-explorer';
import {
	filePathKey,
	type FilePathRules,
	type FileRecordStorage,
	type FileRoot,
	type FileRootEvent,
	type FileSessionHold,
	type FileSessionRegistry,
	type FileWorkspaceSession,
} from '../file-session';
import { TimelineMemory } from '../file-timeline';
import { SourceControlPlaces, type SourceControlPlace } from '../source-control';
import type { UserSettingsControl } from '../user-settings';

/** A session's files in one place; others stand for them once they are found in another. */
interface FileBarFiles {
	/** Their root as it was last told; null before the first. */
	readonly root: () => FileRoot | null;
}

/** What the File Bar's views show of one session's files. */
export interface FileBarPlace {
	readonly explorer: ExplorerPlace;
	/** The files, by which the Search view knows whether its results are of them. */
	readonly files: FileBarFiles;
	readonly session: FileWorkspaceSession;
	readonly sourceControl: SourceControlPlace;
	readonly timeline: TimelineMemory;
}

export interface FileBarPlacesOptions {
	/** The locale the views sort and say what they show in. */
	readonly intl: IntlShape;
	readonly sessions: FileSessionRegistry;
	/** The user's settings; without them each keeps its default. */
	readonly settings: UserSettingsControl | undefined;
	/** Where the views keep what outlasts the window; without it they keep nothing there. */
	readonly storage: FileRecordStorage | undefined;
}

/** Where a place's files stood as their root was last told. */
interface FileBarGround {
	/** The folder the Session gave them then; null for a terminal's, which it does not know. */
	readonly folder: string | null;
	readonly root: FileRoot;
	readonly rules: FilePathRules;
}

interface KeptPlace {
	/** Runs while a terminal's root has yet to say whether its files are where they were. */
	doubt: ReturnType<typeof setTimeout> | null;
	/** Where the files the place shows are; null while it shows none. */
	ground: FileBarGround | null;
	readonly hold: FileSessionHold;
	/** The terminal, or the Workspace for its own files. */
	readonly id: string;
	/** The machine of the files the place shows. */
	machine: string;
	/** Whether the root moved below the views, which show the files there only once they read them. */
	moved: boolean;
	place: FileBarPlace;
	/** Whether the root was told since it is followed. */
	told: boolean;
	/** Ends following the root; null while it is not followed. */
	unfollow: (() => void) | null;
}

/** How many places are remembered beside the one shown. */
const REMEMBERED_PLACES = 12;
/** About how many bytes those may take together; one that leaves no room for another goes itself. */
const REMEMBERED_BYTES = 16 * 1024 * 1024;
/** How many places of the Workspace shown have their root followed, the one shown among them. */
const FOLLOWED_PLACES = 4;
/** How long a terminal's root may take to be told before its place starts afresh. */
const DOUBT_MILLISECONDS = 1000;

function sameRoot(ground: FileBarGround, root: FileRoot): boolean {
	if (ground.root.state === 'none' || root.state === 'none')
		return ground.root.state === root.state;
	return standsAt(ground, root.path);
}

/** About how many bytes what a place's views hold takes. */
function weightOf({ explorer, sourceControl }: FileBarPlace): number {
	return explorer.weight + sourceControl.weight;
}

/** Whether the ground's root is this folder. */
function standsAt({ root, rules }: FileBarGround, folder: string): boolean {
	return root.state !== 'none' && filePathKey(root.path, rules) === filePathKey(folder, rules);
}

/**
 * What the File Bar showed last: the files of Workspaces and of their terminals, each with what its
 * views read of them and where the person was. A place shown again is so in its first frame as it
 * was left, and its views read it again behind that.
 *
 * It is a memory, not a set of open views. A place at rest holds no stream and no folder on its
 * machine, only its session, which costs that nothing. The places are bounded in number and in what
 * they take of the window's memory, the ones shown longest ago going first, and end with the window.
 *
 * What a place shows is only ever of its own files. The Session says which machine and folder a
 * Workspace's are in, so one that changed either starts afresh. A terminal's folder is known to its
 * machine alone: while its Workspace shows, the roots of the last few places are followed, and a
 * terminal shown again after that waits until its root is told.
 */
export class FileBarPlaces {
	readonly #explorers: ExplorerPlaces;
	/** By the terminal or the Workspace, the one shown longest ago first. */
	readonly #kept = new Map<string, KeptPlace>();
	readonly #listeners = new Set<() => void>();
	readonly #sessions: FileSessionRegistry;
	#shown: KeptPlace | null = null;
	readonly #sourceControl: SourceControlPlaces;
	#unsubscribe: (() => void) | null = null;

	constructor({ intl, sessions, settings, storage }: FileBarPlacesOptions) {
		this.#explorers = new ExplorerPlaces({ intl, settings, storage });
		this.#sessions = sessions;
		this.#sourceControl = new SourceControlPlaces({ intl, settings, storage });
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/**
	 * What the views show of a Workspace's files, or with `terminal` of that terminal's; null before
	 * they are first shown, and while what is remembered may be of another place.
	 */
	placeOf(workspaceId: string, terminal: string | null): FileBarPlace | null {
		const kept = this.#kept.get(terminal ?? workspaceId);
		return kept !== undefined && this.#stands(kept) ? kept.place : null;
	}

	/** The session of those files, which what is no view follows as well; null before they show. */
	sessionOf(workspaceId: string, terminal: string | null): FileWorkspaceSession | null {
		return this.#kept.get(terminal ?? workspaceId)?.hold.session ?? null;
	}

	/** Shows a place's files, in a File Bar that is `open` or hidden meanwhile. */
	show(workspaceId: string, terminal: string | null, open: boolean): void {
		const id = terminal ?? workspaceId;
		const kept = this.#kept.get(id) ?? this.#open(workspaceId, terminal);
		// After the first session, so that it has moved where its Workspace did as this hears of it.
		this.#unsubscribe ??= this.#sessions.subscribe(() => this.#onSession());
		this.#kept.delete(id);
		this.#kept.set(id, kept);
		this.#shown = kept;
		const moved = kept.hold.session.machine !== kept.machine;
		if (moved || (terminal === null && !this.#stands(kept))) this.#forget(kept);
		const own = [...this.#kept.values()].filter(
			({ hold }) => hold.session.workspaceId === workspaceId,
		);
		let followed = own.slice(-FOLLOWED_PLACES);
		// While it is hidden, only a terminal's folder could change without the Session saying so.
		if (!open) followed = terminal === null ? [] : [kept];
		this.#follow(new Set(followed));
		this.#prune();
		this.#tell();
	}

	/** Shows no files, as where no Workspace does. */
	hide(): void {
		this.#shown = null;
		this.#follow(new Set());
		this.#prune();
	}

	/** Keeps at once what is to outlast the window, as when it goes away. */
	save(): void {
		this.#sourceControl.save();
	}

	/** Forgets every place, as when the window's files come from elsewhere. */
	clear(): void {
		this.#unsubscribe?.();
		this.#unsubscribe = null;
		this.#shown = null;
		for (const kept of this.#kept.values()) this.#drop(kept);
		this.#sourceControl.release();
	}

	#open(workspaceId: string, terminal: string | null): KeptPlace {
		const hold = this.#sessions.hold(workspaceId, terminal);
		return {
			doubt: null,
			ground: null,
			hold,
			id: terminal ?? workspaceId,
			machine: hold.session.machine,
			moved: false,
			place: this.#placeOver(hold.session),
			told: false,
			unfollow: null,
		};
	}

	#placeOver(session: FileWorkspaceSession): FileBarPlace {
		const id = session.terminal ?? session.workspaceId;
		return {
			explorer: this.#explorers.open(session),
			files: { root: () => this.#kept.get(id)?.ground?.root ?? null },
			session,
			sourceControl: this.#sourceControl.open(session),
			timeline: new TimelineMemory(),
		};
	}

	/** Whether the files a place shows are those of its session, as far as anything says. */
	#stands({ ground, hold: { session }, id, machine, told }: KeptPlace): boolean {
		if (session.machine !== machine) return false;
		if (ground === null || told) return true;
		return session.terminal === null && this.#sessions.folderOf(id) === ground.folder;
	}

	/** Follows the roots of these places, and no other's. */
	#follow(followed: ReadonlySet<KeptPlace>): void {
		for (const kept of this.#kept.values()) {
			if (!followed.has(kept)) this.#rest(kept);
			else if (kept.unfollow === null) {
				if (!this.#stands(kept)) {
					kept.doubt = setTimeout(() => this.#forget(kept), DOUBT_MILLISECONDS);
				}
				kept.unfollow = kept.hold.session.subscribe((event) => this.#onRoot(kept, event));
			}
		}
	}

	#rest(kept: KeptPlace): void {
		if (kept.unfollow === null) return;
		this.#unfollow(kept);
		const { ground, told } = kept;
		kept.told = false;
		// A machine that said nothing changed nothing of what was known before.
		if (ground !== null && !told) return;
		const folder = this.#sessions.folderOf(kept.id);
		// Only what surely stood where the files are now is worth remembering.
		const settled =
			ground !== null &&
			(folder === ground.folder || (folder !== null && standsAt(ground, folder))) &&
			(!kept.moved || kept.place.sourceControl.isOf(ground.root, ground.rules));
		if (!settled) {
			this.#forget(kept);
			return;
		}
		kept.ground = { ...ground, folder };
		kept.moved = false;
	}

	#unfollow(kept: KeptPlace): void {
		kept.unfollow?.();
		kept.unfollow = null;
		this.#endDoubt(kept);
	}

	#endDoubt(kept: KeptPlace): void {
		if (kept.doubt !== null) clearTimeout(kept.doubt);
		kept.doubt = null;
	}

	#onRoot(kept: KeptPlace, event: FileRootEvent): void {
		if (event.kind === 'gap') {
			if (kept.hold.session.machine !== kept.machine) this.#forget(kept);
			return;
		}
		const rules = event.kind === 'snapshot' ? event.rules : kept.ground?.rules;
		// An update carries the root only when it moved, appeared or went missing.
		if (event.root === null || rules === undefined) return;
		if (kept.ground !== null && !sameRoot(kept.ground, event.root)) {
			// A root that moves below the views takes them along, and one that moved unseen does not.
			if (event.kind === 'update') this.#followRoot(kept, event.root, rules);
			else this.#forget(kept);
		}
		kept.ground = { folder: this.#sessions.folderOf(kept.id), root: event.root, rules };
		kept.told = true;
		this.#endDoubt(kept);
		this.#tell();
	}

	/** Has what no view shows start afresh, which would take the folder the root left for this one. */
	#followRoot(kept: KeptPlace, root: FileRoot, rules: FilePathRules): void {
		kept.moved = true;
		const { explorer, sourceControl, timeline } = kept.place;
		explorer.follow(root, rules);
		timeline.forget();
		if (sourceControl.model.awake || sourceControl.isOf(root, rules)) return;
		sourceControl.forget(false);
		kept.place = { ...kept.place, sourceControl: this.#sourceControl.open(kept.hold.session) };
	}

	/** The Session's Workspaces or terminals may have moved or gone. */
	#onSession(): void {
		for (const kept of this.#kept.values()) {
			if (kept !== this.#shown && !this.#sessions.has(kept.id)) this.#drop(kept);
			else if (kept.hold.session.machine !== kept.machine) this.#forget(kept);
		}
	}

	/** Has a place start afresh, as its files are in another place than those it showed. */
	#forget(kept: KeptPlace): void {
		const { session } = kept.hold;
		this.#endDoubt(kept);
		kept.place.explorer.dispose();
		kept.place.sourceControl.forget(session.machine !== kept.machine);
		kept.ground = null;
		kept.machine = session.machine;
		kept.moved = false;
		kept.place = this.#placeOver(session);
		this.#tell();
	}

	/** Lets go of places whose Workspace or terminal is gone, and of those past the bounds. */
	#prune(): void {
		let places = 0;
		let bytes = 0;
		for (const kept of [...this.#kept.values()].reverse()) {
			if (kept === this.#shown) continue;
			const weight = weightOf(kept.place);
			const fits = places < REMEMBERED_PLACES && bytes + weight <= REMEMBERED_BYTES;
			if (!fits || !this.#sessions.has(kept.id)) {
				this.#drop(kept);
				continue;
			}
			places += 1;
			bytes += weight;
		}
	}

	#drop(kept: KeptPlace): void {
		this.#unfollow(kept);
		this.#kept.delete(kept.id);
		kept.place.explorer.dispose();
		kept.place.sourceControl.dispose();
		kept.hold.release();
	}

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}
