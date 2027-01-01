import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	encodeFileContentEditor,
	fileContentTab,
	fileTabId,
	fileTabPath,
	type FileOverlayEvent,
	type FileOverlayPanelTabChange,
	type FileOverlayPanelView,
	type FileOverlayRegistry,
	type FileTab,
	type FileTabContentSync,
	type FileTabInput,
} from '../../file-overlay';
import {
	filePathKey,
	NO_FILE_TERMINAL,
	readFilePathRules,
	type FilePathRules,
	type FileSessionRegistry,
} from '../../file-session';
import {
	findWorkbenchWorkspace,
	listWorkspaceDockedContexts,
	workspaceHoldsArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import {
	collectPanelLeaves,
	type PanelFileContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { readDockedOwnViewInFront } from '../model/readDockedOwnViewInFront';
import { readFloatingRow } from '../model/readFloatingRow';
import { orderOwnViewRow } from '../model/workbench-own-view-row';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchPanelFilePlace } from '../types/workbench-panel-file';
import { panelFileActionScopeId } from '../utils/panelFileActionScopeId';
import { fileTabCloseSettled } from './fileTabCloseSettled';
import { machineTerminals } from './machineTerminals';
import { WorkbenchClosedFilePlaces, type WorkbenchFilePlace } from './WorkbenchClosedFilePlaces';
import { WorkbenchPanelFiles } from './WorkbenchPanelFiles';
import { standFileBeside } from './standFileBeside';
import {
	fileContentLabel,
	fileContentPath,
	findFileContent,
	findPreviewBeside,
	UNCANCELLED,
	workspacePanels,
	type PanelPlace,
	type PlacedPanel,
} from './workbench-file-content-places';
import { hasWorkbenchExclusiveFocusSurface } from '../utils/workbench-focus-dom';

type FileOpened = Extract<FileOverlayEvent, { readonly type: 'file-opened' }>;

/** Where a file opens: in a new Tab of an Area, at a place among its Tabs, or in the floating window. */
type FileOpenDestination =
	| { readonly kind: 'float' }
	| { readonly index?: number; readonly kind: 'new-tab'; readonly terminalContextId: string };

/** The content a Workspace's files open in for a look, with the place it opened at. */
interface PreviewContent extends PanelPlace {
	readonly contentId: string;
}

/** The Tab of the shown Workspace that shows its preview, and the file tab that Keep Open keeps. */
interface WorkbenchFilePreview {
	readonly fileTabId: string;
	readonly tabId: string;
}

interface UseWorkbenchFileContentsOptions {
	/**
	 * Whether the Workspaces' files show as contents of their Panels, as an authority that serves the
	 * Area commands lays them out; otherwise nothing here acts.
	 */
	readonly areas: boolean;
	/** Moves a content, as one that shows already goes beside the Panel an open names. */
	readonly changeAreas: WorkbenchAuthority['changeAreas'];
	/**
	 * Closes a Panel's content as this window's own Close does: asks about unsaved text first and
	 * says what it left undone.
	 */
	readonly closeContent: WorkbenchAuthority['close'];
	/**
	 * A file this window opens into the floating window shows it large from the start, and a view this
	 * window alone has acts while the large one shows it.
	 */
	readonly floatingWindows: Pick<
		WorkbenchFloatingWindows,
		'askDockedView' | 'docked' | 'expect' | 'keepRowOrder' | 'keysBeside' | 'of' | 'subscribe'
	>;
	/** Gives the active tab's view the keyboard, while `stands` holds where it says when. */
	readonly focusFiles: (stands?: () => boolean) => void;
	/** The machine that holds a Workspace's files, by its id, or that runs a terminal, by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** Where an open that failed says so. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	readonly registry: FileOverlayRegistry;
	/**
	 * Moves a Workspace's tabs of the files on `machine` to the files another Client moved their
	 * contents to, each with its unsaved text, as a move from within Orchbee moves them.
	 */
	readonly retargetTabs: (
		workspaceId: string,
		retargets: readonly WorkbenchFileTabRetarget[],
		machine: string | undefined,
	) => void;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/**
	 * The Client's file sessions, which give each machine's path rules for the view of a file a
	 * layout placed by its path; null without a file backend.
	 */
	readonly sessions: FileSessionRegistry | null;
	/** Changes a file content to show the file its tab moved to, as this window renamed or saved it. */
	readonly updateFileContent: WorkbenchAuthority['updateFileContent'];
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The window's Workspaces. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/** A tab, and the file it shows from now on. */
export interface WorkbenchFileTabRetarget {
	readonly id: string;
	readonly input: Extract<FileTabInput, { readonly kind: 'file' | 'search-file' }>;
}

type ContentTab = NonNullable<ReturnType<typeof fileContentTab>>;

/**
 * What this window asked of a file content that the Session has not published yet, which this
 * window's tabs and Panels read in its place meanwhile: its next view, or none as it closes.
 */
type PendingFileContent =
	| { readonly kind: 'closing' }
	| {
			readonly editor: string;
			readonly kind: 'updating';
			readonly label: string;
			readonly path: string | null;
			/**
			 * The `editor` texts the Session may still publish before this one: the content's earlier
			 * ones, null for none.
			 */
			readonly waiting: readonly (string | null)[];
	  };

/** The update this window asked of a file content that the Session has not published yet. */
function pendingUpdate(
	content: { readonly contentId: string; readonly editor: string | null },
	pending: ReadonlyMap<string, PendingFileContent>,
): Extract<PendingFileContent, { readonly kind: 'updating' }> | null {
	const request = pending.get(content.contentId);
	return request?.kind === 'updating' && request.waiting.includes(content.editor) ? request : null;
}

/**
 * A Workspace's Panels as this window's requests for their file contents leave them, without those
 * whose file this window is closing.
 */
function withPendingContents(
	panels: readonly PlacedPanel[],
	pending: ReadonlyMap<string, PendingFileContent>,
): PlacedPanel[] {
	if (pending.size === 0) return [...panels];
	return panels.flatMap((placed) => {
		const { content } = placed.panel;
		if (content.kind !== 'file') return [placed];
		if (pending.get(content.contentId)?.kind === 'closing') return [];
		const update = pendingUpdate(content, pending);
		if (update === null) return [placed];
		const { editor, label, path } = update;
		return [
			{ ...placed, panel: { ...placed.panel, content: { ...content, editor, label, path } } },
		];
	});
}

interface WorkbenchFileContents {
	/**
	 * Opens a file the File Bar opened as a content of the Workspace and shows it: right of the Panel
	 * of the tab it names, where it names one, else where it is open already, else in the Area of Tabs
	 * of the Workspace that last showed a file in this window, else in its floating window. There it
	 * takes a new Tab or, in preview, the one before it opened so, as long as that one stands as it
	 * opened. One that opens again after its close, `reopened`, takes a new Tab where it stood while
	 * its Area is there. Answers whether this window shows it in a Panel of the active Workspace.
	 */
	readonly open: (workspaceId: string, event: FileOpened, reopened?: boolean) => Promise<boolean>;
	/** The Panels that show file contents, as they tell of themselves. */
	readonly panelFiles: WorkbenchPanelFiles;
	/** Where the Panels of a Workspace's files stand, by their file tabs. */
	readonly placesOf: (workspaceId: string) => ReadonlyMap<string, WorkbenchPanelFilePlace>;
	/** Where a file of the Workspace that is closed last stood; null where that is unknown. */
	readonly placeClosed: (workspaceId: string, fileTabId: string) => WorkbenchFilePlace | null;
	/** The active Workspace's preview; null while it has none. */
	readonly preview: WorkbenchFilePreview | null;
	/** The views of the Panels that show a file content, which the overlay draws; absent without Areas. */
	readonly panelViews: readonly FileOverlayPanelView[] | undefined;
	/**
	 * Brings the Panel of a Workspace's file tab to the front, unless its view has the keys and so
	 * shows already; nothing happens for a tab no Panel holds.
	 */
	readonly show: (workspaceId: string, fileTabId: string) => void;
}

/**
 * A Workspace's file contents as its tabs read them. A content on another machine than the
 * Workspace's reads its files through a terminal of the Workspace on that machine, and where none
 * runs through none, since the Workspace's own session has the same path on another machine.
 */
function workspaceFileContents(
	panels: readonly PlacedPanel[],
	workspaceMachine: string,
	machineOf: (id: string) => string,
): FileTabContentSync[] {
	const terminalOn = machineTerminals(panels, machineOf);
	return panels.flatMap(({ panel: { content } }) => {
		if (content.kind !== 'file') return [];
		const tab = fileContentTab(content, workspaceMachine);
		if (tab === null) return [];
		const terminal =
			tab.machine === undefined ? undefined : (terminalOn(tab.machine) ?? NO_FILE_TERMINAL);
		return [{ input: tab.input, machine: tab.machine, terminal }];
	});
}

/** What a sync of a Workspace's contents compares, so an unchanged one sends nothing. */
function contentsKey(contents: readonly FileTabContentSync[]): string {
	return JSON.stringify(contents.map(({ input, machine, terminal }) => [input, machine, terminal]));
}

/**
 * Where a Workspace is laid out in Areas, its file contents are its overlay's tabs: each Workspace's
 * tabs follow the contents of its Panels, the active tab follows the file the person works in, which
 * the focused Panel of the active Workspace shows, and each Panel that shows a file content gets the
 * view of its tab. A file the File Bar opens becomes a content of the Workspace.
 */
export function useWorkbenchFileContents({
	areas,
	changeAreas,
	closeContent,
	floatingWindows,
	focusFiles,
	machineOf,
	notifications,
	openFileContent,
	registry,
	retargetTabs,
	runtime,
	sessions,
	updateFileContent,
	workspaceId,
	workspaces,
}: UseWorkbenchFileContentsOptions): WorkbenchFileContents {
	const intl = useOrchbeeIntl();
	const [panelFiles] = React.useState(() => new WorkbenchPanelFiles());
	const [closedPlaces] = React.useState(() => new WorkbenchClosedFilePlaces());
	const synced = React.useRef(new Map<string, string>());
	// By Workspace, the Area that last showed a file in this window, in the layout or floating, where
	// the next file opens.
	const lastFileAreas = React.useRef(new Map<string, string>());
	// By Workspace, the content files open in for a look. Its tab says whether it still is: an edit,
	// Keep Open and the setting that turns previews off keep it there.
	const previews = React.useRef(new Map<string, PreviewContent>());
	// What the Tab rows read of them, renewed with each change.
	const [previewsShown, setPreviewsShown] = React.useState<ReadonlyMap<string, PreviewContent>>(
		() => new Map(),
	);
	const previewsChanged = (): void => setPreviewsShown(new Map(previews.current));
	// By Workspace, the open that runs, after which the next one finds what it left, and the last one
	// asked for in preview.
	const opening = React.useRef(new Map<string, Promise<boolean>>());
	const lastPreviewOpen = React.useRef(new Map<string, FileOpened>());
	// By content, what this window asked of a file content and the Session has not published yet.
	const pending = React.useRef(new Map<string, PendingFileContent>());
	// The Panels' views read them again with each change.
	const [, pendingChanged] = React.useReducer((count: number) => count + 1, 0);
	const panelsOf = useMemoizedFn((workspace: WorkbenchWorkspace): PlacedPanel[] =>
		withPendingContents(workspacePanels(runtime, workspace), pending.current),
	);
	// By Workspace, the tab each file content showed at the last sync, and whether a move another
	// Client made is moving this window's tabs.
	const contentTabs = React.useRef(new Map<string, ReadonlyMap<string, ContentTab>>());
	const movingElsewhere = React.useRef(false);
	// The contents a close that waits on their tabs' save question removes itself.
	const closing = React.useRef(new Set<string>());
	/**
	 * Moves this window's tab of a file content another Client moved to another file, as a rename or
	 * a Save As there does, to that file, where this window has no tab of it yet: the tab keeps its
	 * unsaved text, so it stays listed unsaved, as VS Code moves a dirty working copy on a rename. A
	 * tab without any makes way for the other file's, as where that Client opened it in preview.
	 */
	const followMovedElsewhere = useMemoizedFn(
		(id: string, panels: readonly PlacedPanel[], workspaceMachine: string) => {
			const shown = new Map<string, ContentTab>();
			for (const {
				panel: { content },
			} of panels) {
				if (content.kind !== 'file') continue;
				const tab = fileContentTab(content, workspaceMachine);
				if (tab !== null) shown.set(content.contentId, tab);
			}
			const before = contentTabs.current.get(id);
			contentTabs.current.set(id, shown);
			const store = registry.peek(id);
			if (before === undefined || store === null) return;
			const open = new Map(store.state.getState().tabs.tabs.map((tab) => [tab.id, tab]));
			const moves = new Map<string | undefined, WorkbenchFileTabRetarget[]>();
			for (const [contentId, tab] of shown) {
				const earlier = before.get(contentId);
				const held = earlier === undefined ? undefined : open.get(earlier.id);
				const { input } = tab;
				if (earlier === undefined || held === undefined || earlier.input.kind !== input.kind) {
					continue;
				}
				if (input.kind !== 'file' && input.kind !== 'search-file') continue;
				const moved =
					earlier.id === tab.id
						? fileTabPath(earlier.input) !== fileTabPath(input)
						: held.unsaved && !open.has(tab.id);
				if (!moved) continue;
				moves.set(tab.machine, [...(moves.get(tab.machine) ?? []), { id: earlier.id, input }]);
			}
			if (moves.size === 0) return;
			movingElsewhere.current = true;
			try {
				for (const [machine, retargets] of moves) retargetTabs(id, retargets, machine);
			} finally {
				movingElsewhere.current = false;
			}
		},
	);
	/** Forgets each request the Session published, or that another Client's change overtook. */
	const settlePending = useMemoizedFn(() => {
		if (pending.current.size === 0) return;
		const editors = new Map<string, string | null>();
		for (const workspace of workspaces) {
			for (const {
				panel: { content },
			} of workspacePanels(runtime, workspace)) {
				if (content.kind === 'file') editors.set(content.contentId, content.editor);
			}
		}
		let settled = false;
		for (const [contentId, request] of pending.current) {
			const editor = editors.get(contentId);
			if (
				editor !== undefined &&
				(request.kind === 'closing' || request.waiting.includes(editor))
			) {
				continue;
			}
			pending.current.delete(contentId);
			settled = true;
		}
		if (settled) pendingChanged();
	});
	// By file content a layout placed by its path, which session's path rules this window reads to
	// name its view, and for which path: kept while it names it and after the Session refused that, so
	// that it asks once, and dropped once the content names a view.
	const naming = React.useRef(new Map<string, string>());
	/** A file content of a Workspace as the Session holds it now; null once it has none of that id. */
	const publishedContent = (id: string, contentId: string): PanelFileContent | null => {
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), id);
		if (workspace === undefined) return null;
		for (const {
			panel: { content },
		} of workspacePanels(runtime, workspace)) {
			if (content.kind === 'file' && content.contentId === contentId) return content;
		}
		return null;
	};
	/**
	 * Names the view of a file content a layout placed by its path: the view a File Bar open shows that
	 * file in, which keys it by the path rules of the content's machine. Windows that name one at once
	 * ask the same and meet as `unchanged`.
	 */
	const nameView = useMemoizedFn(
		async (
			id: string,
			content: PanelFileContent,
			path: string,
			terminal: string | null,
			attempt: string,
		): Promise<void> => {
			if (sessions === null || updateFileContent === undefined) return;
			const hold = sessions.hold(id, terminal);
			let rules: FilePathRules | null;
			try {
				rules = await readFilePathRules(hold.session, UNCANCELLED.signal);
			} finally {
				hold.release();
			}
			const { contentId, label } = content;
			if (naming.current.get(contentId) !== attempt) return;
			// The machine's files did not answer in time; a later sync asks again.
			if (rules === null) {
				naming.current.delete(contentId);
				return;
			}
			// Another window may have named or moved it meanwhile.
			const now = publishedContent(id, contentId);
			if (now === null || now.editor !== null || now.path !== path) return;
			const editor = encodeFileContentEditor({
				kind: 'file',
				resource: { key: filePathKey(path, rules), path },
			});
			if (editor === null) {
				void notifications.notify({
					message: intl.formatMessage(fileOverlayMessages.panelOpenRefused, { name: label }),
					severity: 'info',
				});
				return;
			}
			// Its Panel shows the file before the Session publishes the view.
			pending.current.set(contentId, { editor, kind: 'updating', label, path, waiting: [null] });
			pendingChanged();
			sync();
			const result = await updateFileContent(UNCANCELLED, { contentId, editor });
			if (result.kind === 'completed' || result.kind === 'unchanged') return;
			const request = pending.current.get(contentId);
			if (request?.kind === 'updating' && request.editor === editor) {
				pending.current.delete(contentId);
				pendingChanged();
				sync();
			}
			if (result.kind === 'cancelled') return;
			if (result.kind === 'blocked' && result.code === 'content-unavailable') return;
			void notifications.notify({
				message: intl.formatMessage(fileOverlayMessages.panelOpenFailed, { name: label }),
				severity: 'error',
			});
		},
	);
	/**
	 * Names the view of each file content of a Workspace a layout placed by its path that no window
	 * named yet, as the Session holds them, once this window can read its machine's files: on the
	 * Workspace's machine through the Workspace's files, elsewhere through a terminal there.
	 */
	const nameViews = (
		id: string,
		panels: readonly PlacedPanel[],
		workspaceMachine: string,
		unnamed: Set<string>,
	): void => {
		if (sessions === null || updateFileContent === undefined) return;
		const terminalOn = machineTerminals(panels, machineOf);
		for (const {
			panel: { content },
		} of panels) {
			if (content.kind !== 'file' || content.editor !== null || content.path === null) continue;
			unnamed.add(content.contentId);
			let terminal: string | null = null;
			if (content.machine !== workspaceMachine) {
				const there = terminalOn(content.machine);
				if (
					there === undefined ||
					!sessions.capabilities.has('files-terminal') ||
					!sessions.has(there)
				) {
					continue;
				}
				terminal = there;
			}
			const attempt = `${terminal ?? ''}\n${content.path}`;
			if (naming.current.get(content.contentId) === attempt) continue;
			naming.current.set(content.contentId, attempt);
			void nameView(id, content, content.path, terminal, attempt);
		}
	};
	/** Where each file of a Workspace stands among its Area's Tabs, by its file tab. */
	const filePlaces = (
		workspace: WorkbenchWorkspace,
		panels: readonly PlacedPanel[],
		workspaceMachine: string,
	): ReadonlyMap<string, WorkbenchFilePlace> => {
		const docked = new Set(listWorkspaceDockedContexts(workspace));
		const places = new Map<string, WorkbenchFilePlace>();
		for (const { panel, tabId, terminalContextId } of panels) {
			if (panel.content.kind !== 'file') continue;
			const file = fileContentTab(panel.content, workspaceMachine);
			if (file === null || places.has(file.id)) continue;
			const tabs = runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot();
			const index = tabs?.tabs.findIndex((tab) => tab.tabId === tabId) ?? -1;
			if (index < 0) continue;
			const alone = panels.filter((each) => each.tabId === tabId).length === 1;
			places.set(file.id, {
				floating: !docked.has(terminalContextId),
				index: alone ? index : index + 1,
				terminalContextId,
			});
		}
		return places;
	};
	/** Keeps a preview the person moved, gave a Panel beside it, pinned or named, as VS Code does. */
	const keepMovedPreview = (
		id: string,
		panels: readonly PlacedPanel[],
		workspaceMachine: string,
	): void => {
		const preview = previews.current.get(id);
		if (preview === undefined) return;
		const placed = panels.find(
			({ panel: { content } }) =>
				content.kind === 'file' && content.contentId === preview.contentId,
		);
		if (placed !== undefined) {
			const { tabId, terminalContextId } = placed;
			const context = runtime.getTerminalContext(terminalContextId);
			const tab = context?.tabModel.getSnapshot().tabs.find((each) => each.id === tabId);
			const named = context?.panelWorkspaceStore
				.getTabTitlePolicies()
				.some((policy) => policy.tabId === tabId && policy.customTitle !== null);
			const asOpened =
				tabId === preview.tabId &&
				terminalContextId === preview.terminalContextId &&
				tab?.pinned !== true &&
				named !== true &&
				panels.filter((each) => each.tabId === tabId).length === 1;
			if (asOpened) return;
			const { content } = placed.panel;
			const fileTab = content.kind === 'file' ? fileContentTab(content, workspaceMachine) : null;
			if (fileTab !== null) registry.peek(id)?.dispatch({ id: fileTab.id, type: 'tab-kept' });
		}
		previews.current.delete(id);
		previewsChanged();
	};
	/**
	 * Makes the overlay's tabs follow the Workspaces' file contents, and its active tab the file the
	 * focused Panel shows, unless a view of the overlay's own shows in the large floating window that
	 * has the keys or in the docked row over that Panel, or has the keys itself; with `toPanel`, as the
	 * keys are given to that Panel's file, the file's tab acts wherever they are.
	 */
	const syncTabs = useMemoizedFn((toPanel: boolean) => {
		settlePending();
		const keys = synced.current;
		// The Workspaces as the Session holds them now, which a publication changes before this window
		// renders it, so that the overlay's tabs follow at once, before the keys are asked for one.
		const snapshot = runtime.getSnapshot();
		const current = workspaces.map(
			(workspace) => findWorkbenchWorkspace(snapshot, workspace.id) ?? workspace,
		);
		const unnamed = new Set<string>();
		for (const workspace of current) {
			const published = workspacePanels(runtime, workspace);
			const workspaceMachine = machineOf(workspace.id);
			nameViews(workspace.id, published, workspaceMachine, unnamed);
			const panels = withPendingContents(published, pending.current);
			const before = contentTabs.current.get(workspace.id);
			followMovedElsewhere(workspace.id, panels, workspaceMachine);
			keepMovedPreview(workspace.id, panels, workspaceMachine);
			closedPlaces.follow(workspace.id, filePlaces(workspace, panels, workspaceMachine));
			const contents = workspaceFileContents(panels, workspaceMachine, machineOf);
			const key = contentsKey(contents);
			if (keys.get(workspace.id) !== key) {
				keys.set(workspace.id, key);
				if (contents.length > 0 || registry.peek(workspace.id) !== null) {
					const held = contentTabs.current.get(workspace.id);
					const closed = [...(before ?? [])].flatMap(([contentId, tab]) =>
						held?.has(contentId) === true ? [] : [tab.id],
					);
					registry.store(workspace.id).dispatch({ closed, contents, type: 'tabs-synced' });
				}
			}
			if (workspace.id !== workspaceId) continue;
			// The Area the keys act on, a floating window's while it holds them.
			const context = runtime.getFocusedTerminalContext();
			const activeTabId = context?.panelWorkspaceStore.getActiveTabId() ?? null;
			const tab = context?.panelWorkspaceStore
				.getSnapshot()
				.tabs.find((each) => each.tabId === activeTabId);
			const focused = panels.find(
				(each) => each.tabId === activeTabId && each.panel.id === tab?.focusedPanelId,
			);
			const shown = focused?.panel.content;
			if (focused === undefined || shown?.kind !== 'file') continue;
			lastFileAreas.current.set(workspace.id, focused.terminalContextId);
			const active = fileContentTab(shown, workspaceMachine);
			const store = registry.peek(workspace.id);
			if (active === null || store === null) continue;
			// The overlay's own row acts while the window shows it, also before its view can take the keys.
			const { front, mode } = floatingWindows.of(workspace.id);
			const ownViewShows =
				front === 'own-views' && mode.kind === 'open' && !floatingWindows.keysBeside(workspace.id);
			const inOwnViews =
				document.activeElement?.closest('[data-slot="file-overlay-window-part"]') ?? null;
			// So does one that shows in the docked row of the Area the keys act on, over this Panel.
			const dockedShows = readDockedOwnViewInFront(runtime, floatingWindows) !== null;
			if (!toPanel && (ownViewShows || dockedShows || inOwnViews !== null)) continue;
			if (store.state.getState().tabs.activeId !== active.id) {
				store.dispatch({ id: active.id, type: 'tab-activated' });
			}
		}
		for (const contentId of naming.current.keys()) {
			if (!unnamed.has(contentId)) naming.current.delete(contentId);
		}
		const listed = new Set(workspaces.map((workspace) => workspace.id));
		closedPlaces.retain(listed);
		for (const id of keys.keys()) if (!listed.has(id)) keys.delete(id);
		for (const id of contentTabs.current.keys()) {
			if (!listed.has(id)) contentTabs.current.delete(id);
		}
		for (const id of lastFileAreas.current.keys()) {
			if (!listed.has(id)) lastFileAreas.current.delete(id);
		}
		for (const id of previews.current.keys()) if (!listed.has(id)) previews.current.delete(id);
	});
	const sync = useMemoizedFn(() => syncTabs(false));
	React.useEffect(() => {
		if (!areas) return undefined;
		sync();
		const stopPublications = runtime.subscribe(sync);
		const stopViews = runtime.subscribeClientView(sync);
		// The keys going into the layout beside the window, or back into it, change which file acts.
		const readKeysBeside = (): boolean =>
			workspaceId !== null && floatingWindows.keysBeside(workspaceId);
		let beside = readKeysBeside();
		let stopped = false;
		const stopKeys = floatingWindows.subscribe(() => {
			const now = readKeysBeside();
			if (now === beside) return;
			beside = now;
			// Once what moved them has settled: an overlay may be telling of its own change right now.
			queueMicrotask(() => {
				if (!stopped) sync();
			});
		});
		return () => {
			stopped = true;
			stopPublications();
			stopViews();
			stopKeys();
		};
	}, [areas, floatingWindows, runtime, sync, workspaceId, workspaces]);
	/**
	 * Asks the Session to show another file in a content, which shows it here meanwhile; whether it
	 * does, or that the content is gone.
	 */
	const updateContent = useMemoizedFn(
		async (
			content: PanelFileContent,
			input: FileTabInput,
		): Promise<'failed' | 'gone' | 'updated'> => {
			const editor = encodeFileContentEditor(input);
			if (editor === null || updateFileContent === undefined) return 'failed';
			const label = fileContentLabel(input, intl);
			const path = fileContentPath(input);
			const earlier = pending.current.get(content.contentId);
			const waiting =
				earlier?.kind === 'updating' ? [...earlier.waiting, earlier.editor] : [content.editor];
			pending.current.set(content.contentId, { editor, kind: 'updating', label, path, waiting });
			pendingChanged();
			const result = await updateFileContent(UNCANCELLED, {
				contentId: content.contentId,
				editor,
				label,
				...(path === null ? {} : { path }),
			});
			if (result.kind === 'completed' || result.kind === 'unchanged') return 'updated';
			// The content stays as the Session holds it, and its tab follows it there again.
			const request = pending.current.get(content.contentId);
			if (request?.kind === 'updating' && request.editor === editor) {
				pending.current.delete(content.contentId);
				pendingChanged();
				sync();
			}
			if (result.kind === 'cancelled') return 'gone';
			return result.kind === 'blocked' && result.code === 'content-unavailable' ? 'gone' : 'failed';
		},
	);
	/** Shows the file a content's tab moved to in that content. */
	const followMove = useMemoizedFn((content: PanelFileContent, { input }: FileTab) => {
		if (encodeFileContentEditor(input) === null) return;
		void updateContent(content, input).then((outcome) => {
			if (outcome !== 'failed') return;
			const name = fileContentLabel(input, intl);
			void notifications.notify({
				message: intl.formatMessage(fileOverlayMessages.panelUpdateFailed, { name }),
				severity: 'error',
			});
		});
	});
	/** Closes a content whose tab this window let go of, as the file was deleted or saved elsewhere. */
	const closeLetGo = useMemoizedFn((id: string, content: PanelFileContent, place: PanelPlace) => {
		pending.current.set(content.contentId, { kind: 'closing' });
		pendingChanged();
		void closeContent(UNCANCELLED, {
			contentId: content.contentId,
			panelId: place.panelId,
			tabId: place.tabId,
			terminalContextId: place.terminalContextId,
			type: 'content-close',
		}).then((result) => {
			if (result.kind === 'completed' || result.kind === 'unchanged') return;
			// A refused close keeps the content, whose tab comes back; the authority said why.
			if (pending.current.get(content.contentId)?.kind !== 'closing') return;
			pending.current.delete(content.contentId);
			pendingChanged();
			synced.current.delete(id);
			sync();
		});
	});
	// A file content follows its tab where this window moves the tab to another file, as a rename or
	// a Save As does, and closes with it, as a command on the tab or the file's deletion closes it, in
	// whichever Panel or floating window of the Workspace shows it.
	const followTabs = useMemoizedFn((id: string, changes: readonly FileOverlayPanelTabChange[]) => {
		// A move another Client made is in the Session already.
		if (movingElsewhere.current) return;
		const workspace = workspaces.find((each) => each.id === id);
		if (workspace === undefined) return;
		const workspaceMachine = machineOf(id);
		const files = panelsOf(workspace).flatMap(({ panel, tabId, terminalContextId }) =>
			panel.content.kind === 'file'
				? [
						{
							content: panel.content,
							place: { panelId: panel.id, tabId, terminalContextId },
							tabId: fileContentTab(panel.content, workspaceMachine)?.id,
						},
					]
				: [],
		);
		for (const change of changes) {
			const tabId = change.kind === 'closed' ? change.tab.id : change.from.id;
			for (const file of files) {
				if (file.tabId !== tabId) continue;
				if (change.kind === 'retargeted') followMove(file.content, change.to);
				else if (!closing.current.has(file.content.contentId)) {
					closeLetGo(id, file.content, file.place);
				}
			}
		}
	});
	React.useEffect(() => {
		if (!areas) return undefined;
		return registry.observePanelTabs(followTabs);
	}, [areas, followTabs, registry]);
	// The file contents whose text this window holds unsaved changes for, which the window reports to
	// the Session so that no Client's request removes them meanwhile.
	const holdUnsaved = useMemoizedFn(() => {
		const unsavedTabs = new Map<string, Set<string>>();
		for (const { tab, workspaceId: id } of registry.unsavedTabs()) {
			const tabIds = unsavedTabs.get(id) ?? new Set<string>();
			tabIds.add(tab.id);
			unsavedTabs.set(id, tabIds);
		}
		const held: string[] = [];
		for (const workspace of workspaces) {
			const tabIds = unsavedTabs.get(workspace.id);
			if (tabIds === undefined) continue;
			const workspaceMachine = machineOf(workspace.id);
			for (const {
				panel: { content },
			} of panelsOf(workspace)) {
				if (content.kind !== 'file') continue;
				const tab = fileContentTab(content, workspaceMachine);
				if (tab !== null && tabIds.has(tab.id)) held.push(content.contentId);
			}
		}
		runtime.holdUnsavedContents(held);
	});
	React.useEffect(() => {
		if (!areas) return undefined;
		holdUnsaved();
		const stopTabs = registry.subscribeTabs(holdUnsaved);
		const stopPublications = runtime.subscribe(holdUnsaved);
		return () => {
			stopTabs();
			stopPublications();
			runtime.holdUnsavedContents([]);
		};
	}, [areas, holdUnsaved, registry, runtime, workspaces]);
	// A close from this window that removes file contents first closes their tabs with unsaved text,
	// which asks to save or give it up; a cancelled or failed save keeps every content.
	const closeFiles = useMemoizedFn(async (contentIds: readonly string[]): Promise<boolean> => {
		const wanted = new Set(contentIds);
		for (const workspace of workspaces) {
			const store = registry.peek(workspace.id);
			if (store === null) continue;
			const workspaceMachine = machineOf(workspace.id);
			const ids = new Set(
				panelsOf(workspace).flatMap(({ panel: { content } }) => {
					if (content.kind !== 'file' || !wanted.has(content.contentId)) return [];
					const tab = fileContentTab(content, workspaceMachine);
					return tab === null ? [] : [tab.id];
				}),
			);
			const unsaved = store.state
				.getState()
				.tabs.tabs.filter((tab) => tab.unsaved && ids.has(tab.id))
				.map((tab) => tab.id);
			if (unsaved.length === 0) continue;
			// One save question at a time: while another waits, nothing closes.
			if (store.state.getState().tabs.pendingClose !== null) return false;
			for (const contentId of wanted) closing.current.add(contentId);
			store.dispatch({ target: { ids: unsaved, kind: 'tabs' }, type: 'close-requested' });
			const { activeId: asked, pendingClose } = store.state.getState().tabs;
			if (pendingClose !== null && asked !== null) show(workspace.id, asked);
			const closed = await fileTabCloseSettled(
				store,
				(tab) => tab.unsaved && unsaved.includes(tab.id),
			);
			for (const contentId of wanted) closing.current.delete(contentId);
			if (!closed) return false;
		}
		return true;
	});
	React.useLayoutEffect(() => {
		if (!areas) return undefined;
		return runtime.bindFileContentClose(closeFiles);
	}, [areas, closeFiles, runtime]);
	/**
	 * The file content the focused Panel of the Area the keys act on shows, a floating window's while
	 * it holds them; null while it shows none.
	 */
	const focusedFileContentId = useMemoizedFn((): string | null => {
		const workspace = workspaces.find((each) => each.id === workspaceId);
		const context = workspace === undefined ? null : runtime.getFocusedTerminalContext();
		const activeTabId = context?.panelWorkspaceStore.getActiveTabId() ?? null;
		const tab = context?.panelWorkspaceStore
			.getSnapshot()
			.tabs.find((each) => each.tabId === activeTabId);
		const panel =
			tab === undefined
				? undefined
				: collectPanelLeaves(tab.root).find((each) => each.id === tab.focusedPanelId);
		const shown = panel?.content;
		return shown?.kind === 'file' ? shown.contentId : null;
	});
	// A request from another Client to show a file content gives it the keyboard once its Panel shows
	// it, under the conditions a terminal takes the keyboard on such a request. As a terminal takes
	// them only in the Area the keys act on, the ask lapses once they act elsewhere, as after a move
	// out of the Area, before the view or its content could take them.
	React.useLayoutEffect(() => {
		if (!areas) return undefined;
		return runtime.bindFileContentInputFocus(() => {
			if (!document.hasFocus() || hasWorkbenchExclusiveFocusSurface(document)) return undefined;
			return (contentId) => {
				if (focusedFileContentId() !== contentId) return;
				// The content's tab acts before the ask, which the overlay's own row would otherwise
				// take, closed or shrinking as Escape gives the keys back from its frame.
				syncTabs(true);
				focusFiles(() => focusedFileContentId() === contentId);
			};
		});
	}, [areas, focusFiles, focusedFileContentId, runtime, syncTabs]);
	/**
	 * Shows a content's Tab where this window shows its Area, the floating window large, and makes that
	 * Area the one the keys act on, so the content's view takes the keys the opening asks for; whether
	 * it did. The Area is then where the next file opens. Another Panel maximized in the Tab gives way,
	 * as it does for a terminal that shows.
	 */
	const reveal = useMemoizedFn(
		(contentId: string, place: PanelPlace, workspace: WorkbenchWorkspace): boolean => {
			// The Area shows a file now, whether or not this window shows it.
			lastFileAreas.current.set(workspace.id, place.terminalContextId);
			// An open settles once its publication applied, before this window renders it.
			const current = findWorkbenchWorkspace(runtime.getSnapshot(), workspace.id) ?? workspace;
			if (current.id !== workspaceId || !workspaceHoldsArea(current, place.terminalContextId)) {
				return false;
			}
			const context = runtime.getTerminalContext(place.terminalContextId);
			if (context === null) return false;
			const { panelWorkspaceStore: store, tabModel } = context;
			const { panelId, tabId } = place;
			if (store.getActiveTabId() !== tabId) tabModel.selectTab(tabId);
			const maximized =
				store.getSnapshot().tabs.find((tab) => tab.tabId === tabId)?.maximizedPanelId ?? null;
			if (maximized !== null && maximized !== panelId) {
				store.transition({ panelId: maximized, tabId, type: 'panel-maximization-toggled' });
			}
			const transition = store.transition({ contentId, panelId, tabId, type: 'content-shown' });
			if (transition.outcome === 'rejected') return false;
			// The floating window a file opened into shows large, as for a request that names it.
			runtime.enterArea(place.terminalContextId);
			// The content's tab is the active one before the opening asks for the keys, which the
			// overlay's own row, closed, would otherwise let lapse.
			sync();
			return true;
		},
	);
	const placesOf = useMemoizedFn((id: string): ReadonlyMap<string, WorkbenchPanelFilePlace> => {
		const places = new Map<string, WorkbenchPanelFilePlace>();
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), id);
		if (workspace === undefined) return places;
		const workspaceMachine = machineOf(id);
		const shown = new Set(panelFiles.getFiles().map(({ content }) => content.contentId));
		for (const { panel, tabId, terminalContextId } of panelsOf(workspace)) {
			const { content } = panel;
			const file = content.kind === 'file' ? fileContentTab(content, workspaceMachine) : null;
			if (content.kind !== 'file' || file === null || places.has(file.id)) continue;
			const tabs = runtime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot().tabs;
			places.set(file.id, {
				pinned: tabs?.find((tab) => tab.id === tabId)?.pinned === true,
				shown: shown.has(content.contentId),
				tabId,
				terminalContextId,
			});
		}
		return places;
	});
	const show = useMemoizedFn((id: string, fileTab: string): void => {
		// A view of this window's own that a docked row holds comes in front there, in the Area that
		// has the keys from then on.
		const dockedArea = floatingWindows.askDockedView(id, fileTab);
		if (dockedArea !== null) {
			runtime.focusArea(dockedArea);
			return;
		}
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), id);
		if (workspace === undefined) return;
		const workspaceMachine = machineOf(id);
		// Another Client may show the file in a second Panel, which has it as well as the first.
		const hasKeys = panelFiles
			.getFiles()
			.some(
				({ content }) =>
					fileContentTab(content, workspaceMachine)?.id === fileTab &&
					panelFiles.elementOf(content.contentId).contains(document.activeElement),
			);
		const found = hasKeys ? null : findFileContent(panelsOf(workspace), workspaceMachine, fileTab);
		if (found !== null) reveal(found.contentId, found.place, workspace);
	});
	/** The docked Area that shows a file in this window, else the first that holds one. */
	const dockedFileArea = (
		workspace: WorkbenchWorkspace,
		panels: readonly PlacedPanel[],
	): string | undefined => {
		const docked = new Set(listWorkspaceDockedContexts(workspace));
		const files = panels.filter(
			({ panel, terminalContextId }) =>
				panel.content.kind === 'file' && docked.has(terminalContextId),
		);
		const shown = files.find(
			({ tabId, terminalContextId }) =>
				runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getActiveTabId() ===
				tabId,
		);
		return (shown ?? files[0])?.terminalContextId;
	};
	/**
	 * A new Tab right after the Tab this window shows in the Area that last showed a file, as VS Code
	 * opens an editor beside the active one; where that Area is gone or this window has only started, in
	 * the docked Area that has files, and without one in the floating window.
	 */
	const fileOpenPlace = (
		workspace: WorkbenchWorkspace,
		panels: readonly PlacedPanel[],
	): FileOpenDestination => {
		const last = lastFileAreas.current.get(workspace.id);
		const area =
			last !== undefined && workspaceHoldsArea(workspace, last)
				? last
				: dockedFileArea(workspace, panels);
		const store =
			area === undefined ? undefined : runtime.getTerminalContext(area)?.panelWorkspaceStore;
		if (area === undefined || store === undefined) return { kind: 'float' };
		const shown = store.getSnapshot().tabs.findIndex((tab) => tab.tabId === store.getActiveTabId());
		return { kind: 'new-tab', terminalContextId: area, ...(shown < 0 ? {} : { index: shown + 1 }) };
	};
	/**
	 * Where a file that opens again after its close stood, past the Tabs pinned there; null where its
	 * Area is gone, unless that was the floating window's, which opens again for it.
	 */
	const reopenPlace = (
		workspace: WorkbenchWorkspace,
		fileTab: string,
	): FileOpenDestination | null => {
		const place = closedPlaces.of(workspace.id, fileTab);
		if (place === null) return null;
		const { floating, index, terminalContextId } = place;
		const tabs = workspaceHoldsArea(workspace, terminalContextId)
			? runtime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot().tabs
			: undefined;
		if (tabs === undefined) return floating ? { kind: 'float' } : null;
		const pinned = tabs.filter((tab) => tab.pinned === true).length;
		return {
			index: Math.min(Math.max(index, pinned), tabs.length),
			kind: 'new-tab',
			terminalContextId,
		};
	};
	/**
	 * The place of this window's own view that shows the file already, as that of a new file just saved
	 * does, in the floating window's row or a docked Area's: past the Tabs pinned there, with the row it
	 * stands in and what keeps that row's order; null without one.
	 */
	const ownViewPlace = (
		id: string,
		fileTab: string,
	): {
		readonly destination: FileOpenDestination;
		readonly keep: (row: readonly string[]) => void;
		readonly row: readonly string[];
	} | null => {
		/** The place among an Area's Tabs of the view that stands in `row` with the own views `ownIds`. */
		const among = (
			terminalContextId: string,
			row: readonly string[],
			ownIds: ReadonlySet<string>,
		): FileOpenDestination => {
			const before = row.slice(0, row.indexOf(fileTab)).filter((tabId) => !ownIds.has(tabId));
			const tabs = runtime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot().tabs ?? [];
			const pinned = tabs.filter((tab) => tab.pinned).length;
			return { index: Math.max(before.length, pinned), kind: 'new-tab', terminalContextId };
		};
		const dockedArea = floatingWindows.docked.holderOf(fileTab);
		if (dockedArea !== null) {
			const docked = floatingWindows.docked.rowOf(dockedArea);
			const { ownViews: held, rowOrder } = docked.read();
			const tabs = runtime.getTerminalContext(dockedArea)?.tabModel.getSnapshot().tabs ?? [];
			const row = orderOwnViewRow(tabs, held.tabs, rowOrder);
			const heldIds = new Set(held.tabs.map((view) => view.id));
			return { destination: among(dockedArea, row, heldIds), keep: docked.keepOrder, row };
		}
		const { areaId, ownViews } = floatingWindows.of(id);
		const ownIds = new Set(ownViews.tabs.map((view) => view.id));
		if (!ownIds.has(fileTab)) return null;
		const row = readFloatingRow(runtime, floatingWindows, id);
		const keep = (kept: readonly string[]): void => {
			floatingWindows.keepRowOrder(id, kept);
		};
		if (areaId === null) return { destination: { kind: 'float' }, keep, row };
		return { destination: among(areaId, row, ownIds), keep, row };
	};
	/** The Workspace's preview as its Panels hold it now; null once it is kept, moved or gone. */
	const previewIn = (
		id: string,
		panels: readonly PlacedPanel[],
		workspaceMachine: string,
	): { readonly content: PanelFileContent; readonly place: PanelPlace } | null => {
		const preview = previews.current.get(id);
		const previewId = registry.peek(id)?.state.getState().tabs.previewId ?? null;
		if (preview === undefined || previewId === null) return null;
		for (const { panel } of panels) {
			const { content } = panel;
			if (content.kind !== 'file' || content.contentId !== preview.contentId) continue;
			return fileContentTab(content, workspaceMachine)?.id === previewId
				? { content, place: preview }
				: null;
		}
		return null;
	};
	/** Shows a file this window opened for a look in preview, in place of the one before it. */
	const markPreview = (id: string, preview: PreviewContent, fileTab: string): void => {
		previews.current.set(id, preview);
		previewsChanged();
		// The content's tab joins the others first.
		sync();
		registry.store(id).dispatch({ id: fileTab, type: 'tab-previewed' });
	};
	const openNow = async (id: string, event: FileOpened, reopened?: boolean): Promise<boolean> => {
		// A preview that the next click replaces already never opens.
		if (event.preview && lastPreviewOpen.current.get(id) !== event) return false;
		// An open before this one may have changed the Workspace since this window rendered it.
		const rendered = workspaces.find((each) => each.id === id);
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), id) ?? rendered;
		if (rendered === undefined || workspace === undefined) return false;
		const { input } = event;
		const label = fileContentLabel(input, intl);
		const editor = encodeFileContentEditor(input);
		if (editor === null || openFileContent === undefined) {
			void notifications.notify({
				message: intl.formatMessage(fileOverlayMessages.panelOpenRefused, { name: label }),
				severity: 'info',
			});
			return false;
		}
		const workspaceMachine = machineOf(id);
		const panels = panelsOf(workspace);
		const fileTab = fileTabId(input, event.machine);
		const path = fileContentPath(input) ?? undefined;
		const machine = event.machine ?? workspaceMachine;
		const openAt = (destination: Parameters<typeof openFileContent>[1]['destination']) =>
			openFileContent(UNCANCELLED, { destination, editor, label, machine, path, workspaceId: id });
		const sayFailed = (): void => {
			void notifications.notify({
				message: intl.formatMessage(fileOverlayMessages.panelOpenFailed, { name: label }),
				severity: 'error',
			});
		};
		// A view of this window's own stands in no Panel, so nothing stands beside it.
		const source =
			event.beside === undefined
				? null
				: (findFileContent(panels, workspaceMachine, event.beside)?.place ?? null);
		if (source !== null) {
			const stood = await standFileBeside({
				changeAreas,
				existing:
					findPreviewBeside(panels, workspaceMachine, event, source) ??
					findFileContent(panels, workspaceMachine, fileTab),
				open: openAt,
				source,
			});
			if (stood === 'failed') {
				sayFailed();
				return false;
			}
			if (stood !== 'refused') return reveal(stood.contentId, stood.place, workspace);
		}
		// The same file on the same machine opens once: where it is open, its Tab shows, kept where the
		// open does not ask for a look alone.
		const existing = findFileContent(panels, workspaceMachine, fileTab);
		if (existing !== null) {
			if (!event.preview) registry.peek(id)?.dispatch({ id: fileTab, type: 'tab-kept' });
			return reveal(existing.contentId, existing.place, workspace);
		}
		const ownView = ownViewPlace(id, fileTab);
		// A row whose menu asked holds the view as a new Tab at its end, while its Area is there.
		const row: FileOpenDestination | null =
			event.area !== undefined && workspaceHoldsArea(workspace, event.area)
				? { kind: 'new-tab', terminalContextId: event.area }
				: null;
		const destination =
			ownView?.destination ??
			(reopened === true ? reopenPlace(workspace, fileTab) : null) ??
			row ??
			fileOpenPlace(workspace, panels);
		const inPreview = event.preview && registry.previewsEnabled();
		const replaced = inPreview ? previewIn(id, panels, workspaceMachine) : null;
		// Another Area's preview stays there, as another VS Code group's does.
		const inPlace =
			replaced !== null &&
			destination.kind === 'new-tab' &&
			destination.terminalContextId === replaced.place.terminalContextId &&
			!runtime.getHeldElsewhere().has(replaced.content.contentId);
		if (inPlace && replaced.content.machine === machine) {
			const { content, place } = replaced;
			const updated = updateContent(content, input);
			markPreview(id, { ...place, contentId: content.contentId }, fileTab);
			const shownHere = reveal(content.contentId, place, workspace);
			if ((await updated) === 'updated') return shownHere;
		}
		// The floating window shows large with the file this window opens there.
		const release = destination.kind === 'float' ? floatingWindows.expect() : null;
		let result: Awaited<ReturnType<typeof openFileContent>>;
		try {
			result = await openAt(destination);
		} finally {
			release?.();
		}
		if (result.kind !== 'completed' || result.value === undefined) {
			if (result.kind !== 'cancelled') sayFailed();
			return false;
		}
		const { contentId, panelId, tabId, terminalContextId } = result.value;
		const place = { panelId, tabId, terminalContextId };
		// The Session orders its own Tabs alone, so this window says between which others the Tab stands.
		if (ownView !== null) {
			ownView.keep(ownView.row.map((each) => (each === fileTab ? tabId : each)));
		}
		if (inPreview) markPreview(id, { ...place, contentId }, fileTab);
		const shownHere = reveal(contentId, place, workspace);
		// A content keeps its machine, so a file of another one takes the preview's place as a new one.
		if (inPlace && replaced.content.machine !== machine) {
			closeLetGo(id, replaced.content, replaced.place);
		}
		return shownHere;
	};
	const open = useMemoizedFn(
		(id: string, event: FileOpened, reopened?: boolean): Promise<boolean> => {
			if (event.preview) lastPreviewOpen.current.set(id, event);
			const next = (): Promise<boolean> => openNow(id, event, reopened);
			const opened = opening.current.get(id)?.then(next, next) ?? next();
			opening.current.set(id, opened);
			const settled = (): void => {
				if (opening.current.get(id) !== opened) return;
				opening.current.delete(id);
				lastPreviewOpen.current.delete(id);
			};
			void opened.then(settled, settled);
			return opened;
		},
	);
	const readPreviewId = (): string | null => {
		const tabs =
			workspaceId === null ? undefined : registry.peek(workspaceId)?.state.getState().tabs;
		const shown = tabs?.tabs.find((tab) => tab.id === tabs.previewId);
		return shown?.panel === true ? shown.id : null;
	};
	const previewId = React.useSyncExternalStore(
		registry.subscribeTabs,
		readPreviewId,
		readPreviewId,
	);
	const previewTabId = workspaceId === null ? undefined : previewsShown.get(workspaceId)?.tabId;
	const preview = React.useMemo(
		() =>
			previewId === null || previewTabId === undefined
				? null
				: { fileTabId: previewId, tabId: previewTabId },
		[previewId, previewTabId],
	);
	const files = React.useSyncExternalStore(
		panelFiles.subscribe,
		panelFiles.getFiles,
		panelFiles.getFiles,
	);
	// The views of the contents that no longer show are gone by then.
	React.useEffect(() => panelFiles.dropUnshown(), [files, panelFiles]);
	const workspaceMachine = workspaceId === null ? null : machineOf(workspaceId);
	// A file another window holds unsaved only shows here, unless this window holds it unsaved too.
	const heldElsewhere = React.useSyncExternalStore(
		runtime.subscribeClientView,
		runtime.getHeldElsewhere,
		runtime.getHeldElsewhere,
	);
	const readOwnUnsaved = useMemoizedFn(() => runtime.getUnsavedContents());
	const ownUnsaved = React.useSyncExternalStore(
		runtime.subscribeClientView,
		readOwnUnsaved,
		readOwnUnsaved,
	);
	// What each content shows is read where the tabs read it. A Panel tells of a file the Session
	// published only once it has rendered it, by when this window's request for that file is forgotten:
	// a view that went by the Panel would go back to the file before for a moment, and let go of the
	// editor or the preview with the keys in it.
	const contentsShown = React.useRef<ReadonlyMap<string, PanelFileContent>>(new Map());
	const readContentsShown = (): ReadonlyMap<string, PanelFileContent> => {
		const workspace =
			!areas || workspaceId === null
				? undefined
				: findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
		const panels = workspace === undefined ? [] : panelsOf(workspace);
		const contents = new Map(
			panels.flatMap(({ panel: { content } }) =>
				content.kind === 'file' ? [[content.contentId, content] as const] : [],
			),
		);
		const before = contentsShown.current;
		const same =
			contents.size === before.size &&
			[...contents].every(([contentId, { editor, label }]) => {
				const kept = before.get(contentId);
				return kept !== undefined && kept.editor === editor && kept.label === label;
			});
		if (!same) contentsShown.current = contents;
		return contentsShown.current;
	};
	const contents = React.useSyncExternalStore(
		runtime.subscribe,
		readContentsShown,
		readContentsShown,
	);
	const panelViews = React.useMemo(
		() =>
			!areas || workspaceMachine === null
				? undefined
				: files.flatMap((file) => {
						const { content, offerTitleMenu } = file;
						const shown = contents.get(content.contentId) ?? content;
						// A file a layout placed by its path shows once a window names its view, as a file
						// shows once it loads.
						if (shown.editor === null) return [];
						return [
							{
								actionScopeId: panelFileActionScopeId(content.contentId),
								contentId: content.contentId,
								element: panelFiles.elementOf(content.contentId),
								heldElsewhere:
									heldElsewhere.has(content.contentId) && !ownUnsaved.includes(content.contentId),
								label: shown.label,
								offerTitleMenu,
								tabId: fileContentTab(shown, workspaceMachine)?.id ?? null,
								titleActions: file.titleActions,
								titleActionsMost: file.titleActionsMost,
							},
						];
					}),
		[areas, contents, files, heldElsewhere, ownUnsaved, panelFiles, workspaceMachine],
	);
	const placeClosed = useMemoizedFn((id: string, fileTab: string) => closedPlaces.of(id, fileTab));
	return { open, panelFiles, panelViews, placeClosed, placesOf, preview, show };
}
