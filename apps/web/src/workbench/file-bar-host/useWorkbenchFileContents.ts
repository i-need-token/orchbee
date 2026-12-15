import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	encodeFileContentEditor,
	fileContentTab,
	fileTabId,
	type FileOverlayEvent,
	type FileOverlayPanelView,
	type FileOverlayRegistry,
	type FileTabContentSync,
} from '../../file-overlay';
import { findWorkbenchWorkspace, type WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import {
	collectPanelLeaves,
	panelShownContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchPanelFile, WorkbenchPanelFileAttach } from '../types/workbench-panel-file';
import {
	fileContentLabel,
	findFileContent,
	UNCANCELLED,
	workspacePanels,
	type PanelPlace,
	type PlacedPanel,
} from './workbench-file-content-places';
import { hasWorkbenchExclusiveFocusSurface } from '../utils/workbench-focus-dom';

type FileOpened = Extract<FileOverlayEvent, { readonly type: 'file-opened' }>;

interface UseWorkbenchFileContentsOptions {
	/**
	 * Whether the Workspaces' files show as contents of their Panels, as an authority that serves the
	 * Area commands lays them out; otherwise nothing here acts.
	 */
	readonly areas: boolean;
	/** Gives the active tab's view the keyboard. */
	readonly focusFiles: () => void;
	/** The machine that holds a Workspace's files, by its id, or that runs a terminal, by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** Where an open that failed says so. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	readonly registry: FileOverlayRegistry;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** Shows a floating window of the active Workspace that a file opened into. */
	readonly showFloatingArea: (terminalContextId: string) => void;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The window's Workspaces. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

interface WorkbenchFileContents {
	/** Gives the file views the body of a Panel that shows a file content. */
	readonly attach: WorkbenchPanelFileAttach;
	/**
	 * Opens a file the File Bar opened as a content of the Workspace and shows it: where it is open
	 * already, else in the Panel of the Workspace that last showed a file in this window, else in a new
	 * floating Area. Answers whether this window shows it in a Panel of the active Workspace.
	 */
	readonly open: (workspaceId: string, event: FileOpened) => Promise<boolean>;
	/** The views of the Panels that show a file content, which the overlay draws; absent without Areas. */
	readonly panelViews: readonly FileOverlayPanelView[] | undefined;
}

/** The Panels that show a file content now, with the bodies their views fill. */
class WorkbenchPanelFiles {
	private files: readonly WorkbenchPanelFile[] = [];
	private readonly listeners = new Set<() => void>();

	public readonly attach: WorkbenchPanelFileAttach = (file) => {
		this.files = [...this.files, file];
		this.notify();
		return () => {
			this.files = this.files.filter((each) => each !== file);
			this.notify();
		};
	};

	public readonly getFiles = (): readonly WorkbenchPanelFile[] => this.files;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}

/**
 * A Workspace's file contents as its tabs read them. A content on another machine than the
 * Workspace's reads its files through a terminal of the Workspace on that machine, where one runs.
 */
function workspaceFileContents(
	panels: readonly PlacedPanel[],
	workspaceMachine: string,
	machineOf: (id: string) => string,
): FileTabContentSync[] {
	let terminals: Map<string, string> | null = null;
	const terminalOn = (machine: string): string | undefined => {
		if (terminals === null) {
			terminals = new Map();
			for (const { panel } of panels) {
				for (const content of panel.contents) {
					if (content.kind !== 'terminal') continue;
					const { presentationId } = content.primaryPresentation;
					const there = machineOf(presentationId);
					if (!terminals.has(there)) terminals.set(there, presentationId);
				}
			}
		}
		return terminals.get(machine);
	};
	return panels.flatMap(({ panel }) =>
		panel.contents.flatMap((content) => {
			if (content.kind !== 'file') return [];
			const tab = fileContentTab(content, workspaceMachine);
			if (tab === null) return [];
			const terminal = tab.machine === undefined ? undefined : terminalOn(tab.machine);
			return [{ input: tab.input, machine: tab.machine, terminal }];
		}),
	);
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
	focusFiles,
	machineOf,
	notifications,
	openFileContent,
	registry,
	runtime,
	showFloatingArea,
	workspaceId,
	workspaces,
}: UseWorkbenchFileContentsOptions): WorkbenchFileContents {
	const intl = useOrchbeeIntl();
	const [panelFiles] = React.useState(() => new WorkbenchPanelFiles());
	const synced = React.useRef(new Map<string, string>());
	// By Workspace, the Panel that last showed a file in this window, where the next file opens.
	const lastFilePanels = React.useRef(new Map<string, PanelPlace>());
	const sync = useMemoizedFn(() => {
		const keys = synced.current;
		for (const workspace of workspaces) {
			const panels = workspacePanels(runtime, workspace);
			const workspaceMachine = machineOf(workspace.id);
			const contents = workspaceFileContents(panels, workspaceMachine, machineOf);
			const key = contentsKey(contents);
			if (keys.get(workspace.id) !== key) {
				keys.set(workspace.id, key);
				if (contents.length > 0 || registry.peek(workspace.id) !== null) {
					registry.store(workspace.id).dispatch({ contents, type: 'tabs-synced' });
				}
			}
			if (workspace.id !== workspaceId) continue;
			const context = runtime.getTerminalContext(workspace.terminalContextId);
			const activeTabId = context?.panelWorkspaceStore.getActiveTabId() ?? null;
			const tab = context?.panelWorkspaceStore
				.getSnapshot()
				.tabs.find((each) => each.tabId === activeTabId);
			const focused = panels.find(
				(each) => each.tabId === activeTabId && each.panel.id === tab?.focusedPanelId,
			);
			const shown = focused === undefined ? null : panelShownContent(focused.panel);
			if (focused === undefined || shown?.kind !== 'file') continue;
			lastFilePanels.current.set(workspace.id, {
				panelId: focused.panel.id,
				tabId: focused.tabId,
				terminalContextId: focused.terminalContextId,
			});
			const active = fileContentTab(shown, workspaceMachine);
			const store = registry.peek(workspace.id);
			if (active === null || store === null) continue;
			// The overlay's own row acts while the keys are in its frame.
			if ((document.activeElement?.closest('[data-slot="file-overlay-frame"]') ?? null) !== null) {
				continue;
			}
			if (store.state.getState().tabs.activeId !== active.id) {
				store.dispatch({ id: active.id, type: 'tab-activated' });
			}
		}
		const listed = new Set(workspaces.map((workspace) => workspace.id));
		for (const id of keys.keys()) if (!listed.has(id)) keys.delete(id);
		for (const id of lastFilePanels.current.keys()) {
			if (!listed.has(id)) lastFilePanels.current.delete(id);
		}
	});
	React.useEffect(() => {
		if (!areas) return undefined;
		sync();
		const stopPublications = runtime.subscribe(sync);
		const stopViews = runtime.subscribeClientView(sync);
		return () => {
			stopPublications();
			stopViews();
		};
	}, [areas, runtime, sync, workspaceId, workspaces]);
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
			for (const { panel } of workspacePanels(runtime, workspace)) {
				for (const content of panel.contents) {
					if (content.kind !== 'file') continue;
					const tab = fileContentTab(content, workspaceMachine);
					if (tab !== null && tabIds.has(tab.id)) held.push(content.contentId);
				}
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
				workspacePanels(runtime, workspace).flatMap(({ panel }) =>
					panel.contents.flatMap((content) => {
						if (content.kind !== 'file' || !wanted.has(content.contentId)) return [];
						const tab = fileContentTab(content, workspaceMachine);
						return tab === null ? [] : [tab.id];
					}),
				),
			);
			const unsaved = store.state
				.getState()
				.tabs.tabs.filter((tab) => tab.unsaved && ids.has(tab.id))
				.map((tab) => tab.id);
			if (unsaved.length === 0) continue;
			// One save question at a time: while another waits, nothing closes.
			if (store.state.getState().tabs.pendingClose !== null) return false;
			store.dispatch({ target: { ids: unsaved, kind: 'tabs' }, type: 'close-requested' });
			const closed = await new Promise<boolean>((resolve) => {
				const settled = (): boolean => {
					const { tabs } = store.state.getState();
					if (tabs.pendingClose !== null) return false;
					resolve(!tabs.tabs.some((tab) => tab.unsaved && unsaved.includes(tab.id)));
					return true;
				};
				if (settled()) return;
				const stop = store.state.subscribe(() => {
					if (settled()) stop();
				});
			});
			if (!closed) return false;
		}
		return true;
	});
	React.useLayoutEffect(() => {
		if (!areas) return undefined;
		return runtime.bindFileContentClose(closeFiles);
	}, [areas, closeFiles, runtime]);
	/** The file content the active Workspace's focused Panel shows; null while it shows none. */
	const focusedFileContentId = useMemoizedFn((): string | null => {
		const workspace = workspaces.find((each) => each.id === workspaceId);
		const context =
			workspace === undefined ? null : runtime.getTerminalContext(workspace.terminalContextId);
		const activeTabId = context?.panelWorkspaceStore.getActiveTabId() ?? null;
		const tab = context?.panelWorkspaceStore
			.getSnapshot()
			.tabs.find((each) => each.tabId === activeTabId);
		const panel =
			tab === undefined
				? undefined
				: collectPanelLeaves(tab.root).find((each) => each.id === tab.focusedPanelId);
		const shown = panel === undefined ? null : panelShownContent(panel);
		return shown?.kind === 'file' ? shown.contentId : null;
	});
	// A request from another Client to show a file content gives it the keyboard once its Panel shows
	// it, under the conditions a terminal takes the keyboard on such a request.
	React.useLayoutEffect(() => {
		if (!areas) return undefined;
		return runtime.bindFileContentInputFocus(() => {
			if (!document.hasFocus() || hasWorkbenchExclusiveFocusSurface(document)) return undefined;
			return (contentId) => {
				if (focusedFileContentId() === contentId) focusFiles();
			};
		});
	}, [areas, focusFiles, focusedFileContentId, runtime]);
	/**
	 * Shows a content in its Panel where this window shows that Panel's Area, a floating window as a
	 * window; whether it did. The Panel is then where the next file opens.
	 */
	const reveal = useMemoizedFn(
		(contentId: string, place: PanelPlace, workspace: WorkbenchWorkspace): boolean => {
			// An open settles once its publication applied, before this window renders it.
			const current = findWorkbenchWorkspace(runtime.getSnapshot(), workspace.id) ?? workspace;
			const floating =
				current.floatingTerminalContextIds?.includes(place.terminalContextId) === true;
			if (
				current.id !== workspaceId ||
				(!floating && place.terminalContextId !== current.terminalContextId)
			) {
				return false;
			}
			const context = runtime.getTerminalContext(place.terminalContextId);
			if (context === null) return false;
			if (context.panelWorkspaceStore.getActiveTabId() !== place.tabId) {
				context.tabModel.selectTab(place.tabId);
			}
			const transition = context.panelWorkspaceStore.transition({
				contentId,
				panelId: place.panelId,
				tabId: place.tabId,
				type: 'content-shown',
			});
			if (transition.outcome === 'rejected') return false;
			if (floating) showFloatingArea(place.terminalContextId);
			lastFilePanels.current.set(current.id, place);
			return true;
		},
	);
	const open = useMemoizedFn(async (id: string, event: FileOpened): Promise<boolean> => {
		const workspace = workspaces.find((each) => each.id === id);
		if (workspace === undefined) return false;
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
		const panels = workspacePanels(runtime, workspace);
		// The same file on the same machine opens once: where it is open, it shows.
		const existing = findFileContent(panels, workspaceMachine, fileTabId(input, event.machine));
		if (existing !== null) return reveal(existing.contentId, existing.place, workspace);
		const last = lastFilePanels.current.get(id);
		const target =
			last === undefined
				? undefined
				: panels.find(
						(each) =>
							each.panel.id === last.panelId &&
							each.tabId === last.tabId &&
							each.terminalContextId === last.terminalContextId,
					);
		const path = input.kind === 'file' ? input.resource.path : undefined;
		const result = await openFileContent(UNCANCELLED, {
			destination:
				target === undefined
					? { kind: 'float' }
					: {
							kind: 'panel',
							panelId: target.panel.id,
							tabId: target.tabId,
							terminalContextId: target.terminalContextId,
						},
			editor,
			label,
			machine: event.machine ?? workspaceMachine,
			path,
			workspaceId: id,
		});
		if (result.kind !== 'completed' || result.value === undefined) {
			if (result.kind !== 'cancelled') {
				void notifications.notify({
					message: intl.formatMessage(fileOverlayMessages.panelOpenFailed, { name: label }),
					severity: 'error',
				});
			}
			return false;
		}
		const { contentId, panelId, tabId, terminalContextId } = result.value;
		return reveal(contentId, { panelId, tabId, terminalContextId }, workspace);
	});
	const files = React.useSyncExternalStore(
		panelFiles.subscribe,
		panelFiles.getFiles,
		panelFiles.getFiles,
	);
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
	const panelViews = React.useMemo(
		() =>
			!areas || workspaceMachine === null
				? undefined
				: files.map(({ content, element }) => ({
						contentId: content.contentId,
						element,
						heldElsewhere:
							heldElsewhere.has(content.contentId) && !ownUnsaved.includes(content.contentId),
						label: content.label,
						tabId: fileContentTab(content, workspaceMachine)?.id ?? null,
					})),
		[areas, files, heldElsewhere, ownUnsaved, workspaceMachine],
	);
	return { attach: panelFiles.attach, open, panelViews };
}
