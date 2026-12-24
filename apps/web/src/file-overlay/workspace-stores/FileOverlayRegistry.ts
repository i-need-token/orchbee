import { createStore, type StoreApi } from 'zustand/vanilla';

import type { CodeEditorViewPosition } from '../../code-editor';
import type { FileRecordStorage } from '../../file-session';
import { fileViewKind, type FileView, type FileViewKind } from '../file-previews';
import type { FileTabInput } from '../file-tab-inputs';
import {
	createFileOverlayState,
	fileTabId,
	forgetFileOverlayTabs,
	keepFileOverlayOwnViews,
	readFileOverlayPreviews,
	readFileOverlayTabs,
	transitionFileOverlay,
	writeFileOverlayPreviews,
	writeFileOverlayTabs,
	type FileOverlayEffect,
	type FileOverlayEvent,
	type FileOverlayState,
	type FileTab,
	type FileTabChosenEditor,
} from '../model';
import {
	forgetFileTabPositions,
	readFileTabPositions,
	writeFileTabPositions,
} from './file-tab-positions-storage';
import { readFileViews, writeFileViews } from './file-views-storage';
import { FileTabHistory } from './FileTabHistory';
import { FileTabOpenings } from './FileTabOpenings';

/** Where one Workspace's tabs were left, by their ids, as this device keeps it between runs. */
interface FileTabPositions {
	readonly keep: (positions: ReadonlyMap<string, CodeEditorViewPosition>) => void;
	readonly read: () => ReadonlyMap<string, CodeEditorViewPosition>;
}

/** How each kind of file that shows as its preview and as its code opens, the same in every overlay. */
interface FileOverlayViews {
	/** Whether a file opens as its code, though it has a preview. */
	readonly opensAsCode: (path: string) => boolean;
	/** Keeps the view a person switched a file to, in which the next file of its kind opens. */
	readonly switched: (path: string, view: FileView) => void;
}

/** One Workspace's overlay: its state to select from and the one way to change it. */
export interface FileOverlayStore {
	/** Applies an event and returns the effects for the caller to run; outcomes return as events. */
	readonly dispatch: (event: FileOverlayEvent) => readonly FileOverlayEffect[];
	/** Where the person was in the overlay. */
	readonly history: FileTabHistory;
	/** What opens asked of the open tabs' content beyond their files. */
	readonly openings: FileTabOpenings;
	/** Null where the device keeps nothing. */
	readonly positions: FileTabPositions | null;
	readonly state: Pick<StoreApi<FileOverlayState>, 'getInitialState' | 'getState' | 'subscribe'>;
	readonly views: FileOverlayViews;
}

/**
 * A tab of a Panel's file content that this window moved to another file, as a rename or a Save As
 * does, or closed, as a command or the file's deletion does, which the content then follows.
 */
export type FileOverlayPanelTabChange =
	| { readonly from: FileTab; readonly kind: 'retargeted'; readonly to: FileTab }
	| { readonly kind: 'closed'; readonly tab: FileTab };

/** Hears that a Workspace's overlay now shows another way: not at all, open, or shrunk. */
type FileOverlayModeListener = (
	workspaceId: string,
	kind: FileOverlayState['mode']['kind'],
) => void;

type FileOverlayPanelTabListener = (
	workspaceId: string,
	changes: readonly FileOverlayPanelTabChange[],
) => void;

/** A tab with unsaved edits, with the Workspace and the overlay that hold it. */
interface FileOverlayUnsavedTab {
	readonly store: FileOverlayStore;
	readonly tab: FileTab;
	readonly workspaceId: string;
}

/** What the terminal area shows behind a Workspace's overlay. */
interface FileOverlayTerminalView {
	/** The Workspace's active Tab, or null while it shows none. */
	readonly tabId: string | null;
	/** The terminal context the Tab belongs to, or null while the Workspace's is not loaded. */
	readonly terminalContextId: string | null;
	readonly workspaceId: string;
}

const NO_EFFECTS: readonly FileOverlayEffect[] = [];

/** The tabs of Panels' file contents that this window's own change moved to another file or closed. */
function panelTabChanges(
	before: readonly FileTab[],
	after: readonly FileTab[],
	event: FileOverlayEvent,
): readonly FileOverlayPanelTabChange[] {
	const panelTabs = new Map(before.flatMap((tab) => (tab.panel === true ? [[tab.id, tab]] : [])));
	if (panelTabs.size === 0) return [];
	const afterTabs = new Map(after.map((tab) => [tab.id, tab]));
	switch (event.type) {
		case 'close-decided':
		case 'close-requested':
		case 'close-saved':
		case 'tabs-discarded':
			return [...panelTabs.values()].flatMap((tab): FileOverlayPanelTabChange[] =>
				afterTabs.has(tab.id) ? [] : [{ kind: 'closed', tab }],
			);
		case 'tabs-retargeted':
			break;
		default:
			return [];
	}
	return event.moves.flatMap(({ id, input }): FileOverlayPanelTabChange[] => {
		const from = panelTabs.get(id);
		if (from === undefined) return [];
		// A file moves on its own machine; a rename that changes only case keeps the tab's id.
		const to = afterTabs.get(fileTabId(input, from.machine));
		const moved = to !== undefined && (to.id === id ? to.input !== from.input : !afterTabs.has(id));
		return moved ? [{ from, kind: 'retargeted', to }] : [];
	});
}

function createFileOverlayStore(
	initial: FileOverlayState,
	positions: FileTabPositions | null,
	previewsEnabled: () => boolean,
	reportPanelTabs: (changes: readonly FileOverlayPanelTabChange[]) => void,
	views: FileOverlayViews,
): FileOverlayStore {
	const state = createStore<FileOverlayState>()(() => initial);
	const history = new FileTabHistory(initial.tabs);
	const openings = new FileTabOpenings();
	state.subscribe(({ tabs }, before) => {
		if (tabs !== before.tabs) history.follow(tabs);
	});
	/** The editor a new tab shows its file in, as this device has files of its kind open. */
	const editorOf = (input: FileTabInput): FileTabChosenEditor | undefined =>
		input.kind === 'file' && views.opensAsCode(input.resource.path) ? 'text-editor' : undefined;
	const asKept = (event: FileOverlayEvent): FileOverlayEvent => {
		switch (event.type) {
			case 'file-opened':
				return {
					...event,
					editor: editorOf(event.input),
					preview: event.preview && previewsEnabled(),
				};
			case 'tabs-synced':
				return {
					...event,
					contents: event.contents.map((content) => ({
						...content,
						editor: editorOf(content.input),
					})),
				};
			default:
				return event;
		}
	};
	return {
		dispatch: (event) => {
			const before = state.getState();
			const transition = transitionFileOverlay(before, asKept(event));
			state.setState(transition.state, true);
			if (transition.state.tabs.tabs !== before.tabs.tabs) {
				openings.retain(new Set(transition.state.tabs.tabs.map((tab) => tab.id)));
				const changes = panelTabChanges(before.tabs.tabs, transition.state.tabs.tabs, event);
				if (changes.length > 0) reportPanelTabs(changes);
			}
			return transition.effects;
		},
		history,
		openings,
		positions,
		state,
		views,
	};
}

/** Keeps the tab in preview open, if there is one. */
function keepPreviewTab(store: FileOverlayStore): void {
	const { previewId } = store.state.getState().tabs;
	if (previewId !== null) store.dispatch({ id: previewId, type: 'tab-kept' });
}

function filePositionsOf(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): FileTabPositions | null {
	if (storage === undefined) return null;
	return {
		keep: (positions) => writeFileTabPositions(storage, workspaceId, positions),
		read: () => readFileTabPositions(storage, workspaceId),
	};
}

/**
 * The overlays of one Workbench's Workspaces. Each starts when something first asks for it, as this
 * device last kept it or else closed, and lives while its Workspace does, so a Workspace switch keeps
 * every overlay's tabs, mode and tier. Each change to what the device keeps of an overlay is kept.
 */
export class FileOverlayRegistry {
	/** The kinds of files that open as their code. */
	private asCode: ReadonlySet<FileViewKind>;
	/** The Workspaces the window listed last, whose disappearance drops what the device keeps. */
	private listed: ReadonlySet<string> = new Set();
	private previews: boolean;
	private shown: FileOverlayTerminalView | null = null;
	private readonly storage: FileRecordStorage | undefined;
	/**
	 * Whether the Workspaces' files show as contents of their Panels, where the Session holds them:
	 * each overlay then starts empty, and the device keeps none of its tabs.
	 */
	private readonly areas: boolean;
	private readonly stores = new Map<string, FileOverlayStore>();
	private readonly modeListeners = new Set<FileOverlayModeListener>();
	private readonly panelTabListeners = new Set<FileOverlayPanelTabListener>();
	private readonly tabListeners = new Set<() => void>();

	public constructor(storage?: FileRecordStorage, areas = false) {
		this.asCode = readFileViews(storage);
		this.previews = readFileOverlayPreviews(storage);
		this.storage = storage;
		this.areas = areas;
	}

	/** Whether files can open in preview, VS Code's Enable Preview Editors. */
	public readonly previewsEnabled = (): boolean => this.previews;

	/**
	 * Lets files open in preview or not, which this device keeps. Once they do not, every open keeps
	 * its tab, and the tabs in preview stay too, as VS Code pins its preview editors.
	 */
	public readonly setPreviewsEnabled = (enabled: boolean): void => {
		this.previews = enabled;
		writeFileOverlayPreviews(this.storage, enabled);
		if (enabled) return;
		for (const store of this.stores.values()) keepPreviewTab(store);
	};

	private readonly views: FileOverlayViews = {
		opensAsCode: (path) => {
			const kind = fileViewKind(path);
			return kind !== null && this.asCode.has(kind);
		},
		switched: (path, view) => {
			const kind = fileViewKind(path);
			if (kind === null || this.asCode.has(kind) === (view === 'code')) return;
			const others = [...this.asCode].filter((each) => each !== kind);
			this.asCode = new Set(view === 'code' ? [...others, kind] : others);
			writeFileViews(this.storage, this.asCode);
		},
	};

	public store(workspaceId: string): FileOverlayStore {
		let store = this.stores.get(workspaceId);
		if (store === undefined) {
			// Where Panels show the files, the overlay keeps only its own views, which take those of the
			// record from before Panels that no Panel can show before the rest move into Panels.
			const record = this.areas ? 'own-views' : 'overlay';
			if (this.areas) keepFileOverlayOwnViews(this.storage, workspaceId);
			const restored = readFileOverlayTabs(this.storage, workspaceId, record);
			store = createFileOverlayStore(
				restored ?? createFileOverlayState(),
				filePositionsOf(this.storage, workspaceId),
				this.previewsEnabled,
				(changes) => {
					for (const listener of this.panelTabListeners) listener(workspaceId, changes);
				},
				this.views,
			);
			if (!this.previews) keepPreviewTab(store);
			store.state.subscribe((state, previous) => {
				writeFileOverlayTabs(this.storage, workspaceId, state, previous, record);
				const { kind } = state.mode;
				if (kind !== previous.mode.kind) {
					for (const listener of this.modeListeners) listener(workspaceId, kind);
				}
				if (
					state.tabs.tabs === previous.tabs.tabs &&
					state.tabs.activeId === previous.tabs.activeId &&
					state.tabs.previewId === previous.tabs.previewId &&
					state.tabs.stickyCount === previous.tabs.stickyCount
				) {
					return;
				}
				for (const listener of this.tabListeners) listener();
			});
			this.stores.set(workspaceId, store);
		}
		return store;
	}

	/** A Workspace's overlay once anything asked for it, even of one that is gone; null without one. */
	public readonly peek = (workspaceId: string): FileOverlayStore | null =>
		this.stores.get(workspaceId) ?? null;

	/**
	 * Every overlay's tabs with unsaved edits, Workspace by Workspace, including the overlay of a
	 * Workspace that is gone but whose unsaved tabs keep it.
	 */
	public readonly unsavedTabs = (): readonly FileOverlayUnsavedTab[] => {
		const unsaved: FileOverlayUnsavedTab[] = [];
		for (const [workspaceId, store] of this.stores) {
			for (const tab of store.state.getState().tabs.tabs) {
				if (tab.unsaved) unsaved.push({ store, tab, workspaceId });
			}
		}
		return unsaved;
	};

	/**
	 * Hears each tab of a Panel's file content that this window moved to another file or let go of
	 * itself, with its Workspace, so the content follows; a change the contents brought hears nothing.
	 */
	public readonly observePanelTabs = (listener: FileOverlayPanelTabListener): (() => void) => {
		this.panelTabListeners.add(listener);
		return () => {
			this.panelTabListeners.delete(listener);
		};
	};

	/** Hears each change to how an overlay shows; one that starts shown says so to no one. */
	public readonly subscribeModes = (listener: FileOverlayModeListener): (() => void) => {
		this.modeListeners.add(listener);
		return () => {
			this.modeListeners.delete(listener);
		};
	};

	/**
	 * Hears each change to any overlay's tabs or to which of them are active, in preview or pinned, and
	 * each overlay dropped while tabs of it were unsaved.
	 */
	public readonly subscribeTabs = (listener: () => void): (() => void) => {
		this.tabListeners.add(listener);
		return () => {
			this.tabListeners.delete(listener);
		};
	};

	/** Delivers an event to a Workspace's overlay; one that was never asked for has nothing to change. */
	public notify(workspaceId: string, event: FileOverlayEvent): readonly FileOverlayEffect[] {
		return this.stores.get(workspaceId)?.dispatch(event) ?? NO_EFFECTS;
	}

	/**
	 * Records what the terminal area shows, null outside any Workspace. Showing another Workspace or
	 * another Tab replaces the terminal behind the overlay that was in front, which shrinks to
	 * picture-in-picture. A terminal context that arrives or reloads for the same Workspace replaces
	 * nothing.
	 */
	public showTerminal(view: FileOverlayTerminalView | null): void {
		const before = this.shown;
		this.shown = view;
		if (before === null) return;
		const sameTerminal =
			view !== null &&
			view.workspaceId === before.workspaceId &&
			(view.terminalContextId !== before.terminalContextId || view.tabId === before.tabId);
		if (!sameTerminal) this.notify(before.workspaceId, { type: 'terminal-replaced' });
	}

	/**
	 * Drops the overlays of Workspaces that are gone, with what the device keeps of each the window
	 * listed or kept. One holding unsaved tabs stays in memory, so the unsaved work of a Workspace that
	 * disappears waits for the person to save or discard it.
	 */
	public retain(workspaceIds: ReadonlySet<string>): void {
		const gone = new Set([...this.listed].filter((workspaceId) => !workspaceIds.has(workspaceId)));
		this.listed = new Set(workspaceIds);
		for (const [workspaceId, store] of this.stores) {
			if (workspaceIds.has(workspaceId)) continue;
			if (store.state.getState().tabs.tabs.some((tab) => tab.unsaved)) continue;
			this.stores.delete(workspaceId);
			gone.add(workspaceId);
		}
		this.forget([...gone]);
	}

	/**
	 * Drops the overlay a Workspace that is gone left in memory, with what the device keeps of it, once
	 * the person saved or discarded what it held. One the window lists stays.
	 */
	public readonly drop = (workspaceId: string): void => {
		if (this.listed.has(workspaceId) || !this.stores.delete(workspaceId)) return;
		this.forget([workspaceId]);
		for (const listener of this.tabListeners) listener();
	};

	private forget(workspaceIds: readonly string[]): void {
		forgetFileOverlayTabs(this.storage, workspaceIds);
		if (this.storage !== undefined && workspaceIds.length > 0) {
			forgetFileTabPositions(this.storage, workspaceIds);
		}
	}
}
