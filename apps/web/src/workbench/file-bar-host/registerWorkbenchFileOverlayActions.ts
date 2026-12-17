import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import {
	fileExplorerMessages,
	fileOverlayMessages,
	markdownPreviewMessages,
	workbenchMessages,
} from '@orchbee/i18n';

import {
	FILE_OVERLAY_ACTION_IDS,
	fileOverlayOpenInput,
	isSearchEditorPath,
	type FileOverlayEvent,
	type FileOverlayOpenFile,
	type FileOverlayRegistry,
	type FileOverlayState,
	type FileTab,
	type FileTabOpenings,
	type FileTabs,
} from '../../file-overlay';
import type { DesktopLocalFileHost, FileResource } from '../../file-session';
import { isMarkdownPath } from '../../markdown-preview';
import type { WorkbenchQuickNavigateKeys } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	workbenchFileOverlayTabSelectInput,
	workbenchNewUntitledFileInput,
	workbenchTabPositionInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';
import { actedFileTabs, namedFileTab } from './file-overlay-tab-targets';

/** How the tab picker opens: the item active first, and whether held keys keep it open. */
export interface FileTabPickOptions {
	readonly activation: 'first' | 'last' | 'second';
	/** Shows a tab behind the picker, which keeps the keys, as VS Code's accept in the background. */
	readonly inBackground: (tabId: string) => void;
	/** The tabs' order: the most recently active first, or the row's. */
	readonly order: 'recent' | 'row';
	/** Shows no field, as VS Code's quick navigate does when held keys open the picker. */
	readonly hideInput: boolean;
	/** The chords that opened the picker; letting go of one of their modifier keys picks. */
	readonly quickNavigate: readonly WorkbenchQuickNavigateKeys[];
	/** Ends the pick as cancelled once it aborts. */
	readonly signal: AbortSignal;
}

/** VS Code's editor picker for the shown overlay: its tabs in the quick input. */
export interface FileTabPicker {
	/**
	 * Moves the picker's active item to the next or the previous tab, going round, and arms quick
	 * navigate with the chords given. Answers whether the picker was open.
	 */
	readonly navigate: (
		direction: 'next' | 'previous',
		quickNavigate: readonly WorkbenchQuickNavigateKeys[],
	) => boolean;
	/**
	 * Lists the tabs for the person to pick one; answers its id, or null once the pick is cancelled or
	 * the signal aborts.
	 */
	readonly pick: (options: FileTabPickOptions) => Promise<string | null>;
	/** Whether the picker shows now. */
	readonly showing: () => boolean;
}

interface RegisterWorkbenchFileOverlayActionsOptions {
	/** Runs the Actions others register, as the one that closes the floating window's Area. */
	readonly actionRuntime: Pick<ActionRuntime, 'execute'>;
	/** Applies an event to the shown Workspace's overlay and carries out what it asks of the Workbench. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	/**
	 * Called as a file opens: the File Bar open over the terminal area, which the overlay would cover,
	 * closes and answers whether it held the keys, which then go to the file's tab.
	 */
	readonly fileOpened: () => boolean;
	/**
	 * The Area of Tabs in the Workspace's floating window now, which closes with the overlay's own
	 * tabs there, or null for none; null itself where the overlay is a pop-up of its own.
	 */
	readonly floatingArea: (() => string | null) | null;
	/**
	 * Whether the shown overlay's active tab takes the keys once the overlay shows the change just
	 * dispatched. The latest ask decides, so false withdraws one that still waits for the overlay.
	 */
	readonly focusOverlay: (focus: boolean) => void;
	/** The frame that shows the overlay's tabs over the layout. */
	readonly frame: WorkbenchFloatingFrame;
	/** The shown Workspace's overlay now, read whenever an Action asks. */
	readonly getState: () => FileOverlayState;
	/**
	 * Every tab of the shown Workspace, those its Panels show included, which an open names as the
	 * tab it comes from, as a Markdown preview opens from its file in a Panel.
	 */
	readonly getTabs: () => readonly FileTab[];
	/** The tab of a Panel's file in preview, and whether it is the active one; null without one. */
	readonly getPanelPreview: () => { readonly active: boolean; readonly id: string } | null;
	/**
	 * This computer's file manager, which Reveal in File Explorer shows a tab's file in; null where
	 * the Workbench's files are not on this computer, which offers no such Action.
	 */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Whether a tab shows the files of a terminal that runs on another computer than this one. */
	readonly elsewhere: (tab: FileTab) => boolean;
	/**
	 * The machine of the files of a terminal, by its Presentation, or of the Workspace's own for none,
	 * where that is not the Workspace's: the one a new tab of them names.
	 */
	readonly machineOfTerminal: (terminal: string | undefined) => string | undefined;
	/** What opens ask of the shown overlay's tabs beyond their files. */
	readonly openings: FileTabOpenings;
	/** Whether files can open in preview, which Enable Preview Editors turns on and off. */
	readonly previews: Pick<FileOverlayRegistry, 'previewsEnabled' | 'setPreviewsEnabled'>;
	/** The modifier keys of each chord bound to an Action now, which quick navigate waits on. */
	readonly quickNavigateKeys: (actionId: string) => readonly WorkbenchQuickNavigateKeys[];
	readonly scope: ActionScope;
	readonly tabPicker: FileTabPicker;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The tabs that list files with unsaved edits, which Close Saved keeps as VS Code's does. */
	readonly unsavedLists: () => readonly string[];
	/** The name of the new file numbered `number`, in the Client's locale, as VS Code's `Untitled-1`. */
	readonly untitledName: (number: number) => string;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

/** A tab of the shown overlay that an Action names, and what the row shows of it. */
interface NamedFileTab {
	readonly id: string;
	readonly preview: boolean;
	readonly sticky: boolean;
}

/** The Actions that show a tab they pick from the row by its place. */
type PickedFileTabActionId =
	| typeof WORKBENCH_ACTION_IDS.selectLastFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.selectNextFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab;

interface PickedFileTabAction {
	readonly id: PickedFileTabActionId;
	/** The tab to show from the row as it is now. */
	readonly pick: (tabs: FileTabs) => string | undefined;
	readonly title: ActionMessageDescriptor;
}

/**
 * Whether a file opens in a search editor by its name, as VS Code opens a `.code-search` file in one
 * unless the active editor shows it as text.
 */
function opensSearchEditor(
	resource: FileResource,
	machine: string | undefined,
	active: FileTab | undefined,
): boolean {
	const asText =
		active?.input.kind === 'file' &&
		active.machine === machine &&
		active.input.resource.key === resource.key;
	return !asText && isSearchEditorPath(resource.path);
}

/**
 * What an open shows, once its tab's content is told what it takes as it holds and shows it, of files
 * on `machine` where that is not the Workspace's.
 */
function noteOpening(
	openings: FileTabOpenings,
	input: Parameters<FileOverlayOpenFile>[0],
	{ activeId, tabs }: FileTabs,
	machine: string | undefined,
): Extract<FileOverlayEvent, { readonly type: 'file-opened' }>['input'] {
	if ('change' in input) {
		const { grant, selection } = input;
		openings.note(input.change, machine, { grant, selection });
		return input.change;
	}
	if ('untitled' in input) {
		const { cursors, selection, untitled } = input;
		const opened = { kind: 'untitled', name: untitled } as const;
		openings.note(opened, machine, { cursors, selection });
		return opened;
	}
	if ('markdownPreview' in input) {
		const { fragment = null, grant, markdownPreview } = input;
		openings.note(markdownPreview, machine, { grant, markdownPreview: { fragment } });
		return markdownPreview;
	}
	const { editor, grant, resource } = input;
	const active = tabs.find((tab) => tab.id === activeId);
	if (
		editor === 'search-editor' ||
		(editor === undefined && opensSearchEditor(resource, machine, active))
	) {
		// A search editor reads its file's search, and goes to no place in its results.
		const opened = { kind: 'search-file', resource } as const;
		openings.note(opened, machine, { grant });
		return opened;
	}
	const opened = { kind: 'file', resource } as const;
	openings.note(opened, machine, { ...input, editor, markdownPreview: input.asMarkdownPreview });
	return opened;
}

function activeIndex(tabs: FileTabs): number {
	return tabs.tabs.findIndex((tab) => tab.id === tabs.activeId);
}

/**
 * Open Next Editor and Open Previous Editor go round the row, as VS Code's do within its one editor
 * group; Open Last Editor shows the last tab.
 */
const PICKED_FILE_TAB_ACTIONS: readonly PickedFileTabAction[] = [
	{
		// VS Code parity: workbench.action.nextEditor.
		id: WORKBENCH_ACTION_IDS.selectNextFileOverlayTab,
		pick: (tabs) => tabs.tabs[(activeIndex(tabs) + 1) % tabs.tabs.length]?.id,
		title: fileOverlayMessages.nextEditor,
	},
	{
		// VS Code parity: workbench.action.previousEditor.
		id: WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab,
		pick: (tabs) => {
			const index = activeIndex(tabs);
			return tabs.tabs[index <= 0 ? tabs.tabs.length - 1 : index - 1]?.id;
		},
		title: fileOverlayMessages.previousEditor,
	},
	{
		// VS Code parity: workbench.action.lastEditorInGroup.
		id: WORKBENCH_ACTION_IDS.selectLastFileOverlayTab,
		pick: (tabs) => tabs.tabs.at(-1)?.id,
		title: fileOverlayMessages.lastEditor,
	},
];

/** The Actions that list the tabs in the tab picker. */
interface FileTabPickerAction {
	readonly activation: FileTabPickOptions['activation'];
	readonly id:
		| typeof WORKBENCH_ACTION_IDS.quickOpenLeastRecentFileOverlayTab
		| typeof WORKBENCH_ACTION_IDS.quickOpenPreviousFileOverlayTab
		| typeof WORKBENCH_ACTION_IDS.showAllFileOverlayTabs
		| typeof WORKBENCH_ACTION_IDS.showRecentFileOverlayTabs;
	readonly order: FileTabPickOptions['order'];
	/** Whether the keys that run it hold the picker open until they are let go: quick navigate. */
	readonly quickNavigate: boolean;
	readonly title: ActionMessageDescriptor;
}

const FILE_TAB_PICKER_ACTIONS: readonly FileTabPickerAction[] = [
	{
		activation: 'first',
		// VS Code parity: workbench.action.showEditorsInActiveGroup, and Show Opened Editors in the
		// editor title's menu, workbench.action.showEditorsInGroup.
		id: WORKBENCH_ACTION_IDS.showRecentFileOverlayTabs,
		order: 'recent',
		quickNavigate: false,
		title: fileOverlayMessages.showEditorsByMostRecentlyUsed,
	},
	{
		activation: 'first',
		// VS Code parity: workbench.action.showAllEditors.
		id: WORKBENCH_ACTION_IDS.showAllFileOverlayTabs,
		order: 'row',
		quickNavigate: false,
		title: fileOverlayMessages.showAllEditorsByAppearance,
	},
	{
		// The tab shown before the active one; VS Code's quick navigate starts on the second item.
		activation: 'second',
		// VS Code parity: workbench.action.quickOpenPreviousRecentlyUsedEditorInGroup.
		id: WORKBENCH_ACTION_IDS.quickOpenPreviousFileOverlayTab,
		order: 'recent',
		quickNavigate: true,
		title: fileOverlayMessages.quickOpenPreviousRecentlyUsedEditor,
	},
	{
		activation: 'last',
		// VS Code parity: workbench.action.quickOpenLeastRecentlyUsedEditorInGroup.
		id: WORKBENCH_ACTION_IDS.quickOpenLeastRecentFileOverlayTab,
		order: 'recent',
		quickNavigate: true,
		title: fileOverlayMessages.quickOpenLeastRecentlyUsedEditor,
	},
];

/** The Actions that move through the tab picker while it shows. */
const FILE_TAB_PICKER_NAVIGATIONS = [
	{
		direction: 'next',
		// VS Code parity: workbench.action.quickOpenNavigateNextInEditorPicker.
		id: WORKBENCH_ACTION_IDS.navigateNextInFileTabPicker,
		title: fileOverlayMessages.navigateNextInQuickOpen,
	},
	{
		direction: 'previous',
		// VS Code parity: workbench.action.quickOpenNavigatePreviousInEditorPicker.
		id: WORKBENCH_ACTION_IDS.navigatePreviousInFileTabPicker,
		title: fileOverlayMessages.navigatePreviousInQuickOpen,
	},
] as const;

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};
const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
const MARKDOWN_CATEGORY = { id: 'markdown', title: markdownPreviewMessages.category };

const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * The file overlay's Actions. They exist only in a window that offers the File Bar, for the shown
 * Workspace's overlay. Opening a file names that Workspace as well. A tab Action names its tab with
 * the Workspace that shows it, or without input takes the active tab, as VS Code's editor commands
 * take the active editor; those that act on several tabs take the ones selected with it too. Each is
 * offered only while it has a tab to act on; one that VS Code shows greyed in a tab's menu is disabled
 * where VS Code's precondition fails.
 */
export function registerWorkbenchFileOverlayActions({
	actionRuntime,
	dispatch,
	elsewhere,
	fileOpened,
	floatingArea,
	focusOverlay,
	frame,
	getPanelPreview,
	getState,
	getTabs,
	localFileHost,
	machineOfTerminal,
	openings,
	previews,
	quickNavigateKeys,
	scope,
	tabPicker,
	typedRuntime,
	unsavedLists,
	untitledName,
	workspaceId,
}: RegisterWorkbenchFileOverlayActionsOptions): readonly ActionDisposable[] {
	// Aborts once the Actions go, as when another Workspace shows, so a pick still open ends with them.
	const registered = new AbortController();
	const factsOf = ({ id }: FileTab): NamedFileTab => {
		const { previewId, stickyCount, tabs } = getState().tabs;
		const index = tabs.findIndex((tab) => tab.id === id);
		return { id, preview: previewId === id, sticky: index < stickyCount };
	};
	const namedTab = (input: WorkbenchFileOverlayTabInput): NamedFileTab | null => {
		const tab = namedFileTab(getState().tabs, workspaceId, input);
		return tab === undefined ? null : factsOf(tab);
	};
	/** The tab of a Panel's file in preview that the input names, or that acts without one; null else. */
	const panelPreview = (input: WorkbenchFileOverlayTabInput): string | null => {
		const preview = getPanelPreview();
		if (preview === null) return null;
		const asked =
			input === undefined
				? preview.active
				: input.tabId === preview.id && input.workspaceId === workspaceId;
		return asked ? preview.id : null;
	};
	/** Every tab an Action that acts on several takes, the named one first. */
	const actedTabs = (input: WorkbenchFileOverlayTabInput): readonly NamedFileTab[] =>
		actedFileTabs(getState().tabs, workspaceId, input).map(factsOf);
	/**
	 * The file that a tab shows, as VS Code takes an editor's primary side: a diff's right side. A list
	 * of changes, a search editor without a file, or a version that only Git, Local History or the disk
	 * holds, names none.
	 */
	const fileOf = ({ input }: FileTab): FileResource | null => {
		const shown = input.kind === 'change' ? input.right : input;
		switch (shown.kind) {
			case 'commit-message':
			case 'file':
			case 'search-file':
				return shown.resource;
			default:
				return null;
		}
	};
	const shownFile = (input: WorkbenchFileOverlayTabInput): FileResource | null => {
		const tab = namedFileTab(getState().tabs, workspaceId, input);
		return tab === undefined ? null : fileOf(tab);
	};
	/** The file a tab shows among this computer's files, which its file manager reaches. */
	const localFile = (input: WorkbenchFileOverlayTabInput): FileResource | null => {
		const tab = namedFileTab(getState().tabs, workspaceId, input);
		return tab === undefined || elsewhere(tab) ? null : fileOf(tab);
	};
	/** The Markdown file that a tab shows, which its preview shows as well. */
	const markdownFile = (input: WorkbenchFileOverlayTabInput): FileResource | null => {
		const file = shownFile(input);
		return file !== null && isMarkdownPath(file.path) ? file : null;
	};
	/** Applies the events and says whether they changed the overlay. */
	const apply = (...events: readonly FileOverlayEvent[]): ActionResult<void> => {
		const before = getState();
		for (const event of events) dispatch(event);
		return getState() === before ? { kind: 'unchanged' } : { kind: 'completed' };
	};
	/** Asks for a close; VS Code's group gives the keys to what it shows next, and a list's close too. */
	const close = (
		target: Extract<FileOverlayEvent, { readonly type: 'close-requested' }>['target'],
		input: WorkbenchFileOverlayTabInput,
	): ActionResult<void> => {
		const { activeId } = getState().tabs;
		const result = apply({ target, type: 'close-requested' });
		const { mode, tabs } = getState();
		const shown = tabs.activeId !== null && tabs.activeId !== activeId && mode.kind === 'open';
		if (shown && input?.list !== undefined) focusOverlay(true);
		return result;
	};
	/**
	 * Where a new tab reads its files: in the session and on the machine of the tab the open comes from,
	 * else of the terminal it names, else the Workspace's own; null where the tab it comes from has
	 * closed, which leaves nowhere to read them.
	 */
	const placeOf = (
		input: Parameters<FileOverlayOpenFile>[0],
	): Pick<FileTab, 'machine' | 'terminal'> | null => {
		if (input.from !== undefined) {
			const tab = getTabs().find(({ id }) => id === input.from);
			return tab === undefined ? null : { machine: tab.machine, terminal: tab.terminal };
		}
		const terminal = input.terminal ?? undefined;
		return { machine: machineOfTerminal(terminal), terminal };
	};
	const open = (input: Parameters<FileOverlayOpenFile>[0]): ActionResult<void> => {
		const place = placeOf(input);
		if (place === null) return SCOPE_CHANGED;
		const { machine, terminal } = place;
		const opened = noteOpening(openings, input, getState().tabs, machine);
		const before = 'resource' in input ? input.before : undefined;
		const result = apply({
			before,
			input: opened,
			machine,
			preview: input.preview,
			terminal,
			type: 'file-opened',
		});
		const keysLeftFileBar = fileOpened();
		focusOverlay(input.focus || keysLeftFileBar);
		return result;
	};
	const tabConcurrencyKey = (input: WorkbenchFileOverlayTabInput): string =>
		input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`;
	const tabExecution = {
		concurrency: 'parallel',
		concurrencyKey: tabConcurrencyKey,
		mode: 'foreground',
	} as const;
	const rowExecution = {
		concurrency: 'parallel',
		concurrencyKey: () => `${workspaceId}:row`,
		mode: 'foreground',
	} as const;
	const rowAvailability = (): ActionAvailability =>
		getState().tabs.tabs.length === 0 ? HIDDEN : ENABLED;
	const selectionExecution = {
		concurrency: 'parallel',
		concurrencyKey: () => `${workspaceId}:selection`,
		mode: 'foreground',
	} as const;
	/** Lets the person pick a tab and shows it. */
	const pickTab = async (
		context: ActionExecutionContext,
		start: Omit<FileTabPickOptions, 'inBackground' | 'signal'>,
	): Promise<ActionResult<void>> => {
		if (getState().tabs.tabs.length === 0) return SCOPE_CHANGED;
		const picking = new AbortController();
		const stop = (): void => picking.abort();
		context.signal.addEventListener('abort', stop, { once: true });
		registered.signal.addEventListener('abort', stop, { once: true });
		let picked: string | null;
		try {
			picked = await tabPicker.pick({
				...start,
				inBackground: (id) => {
					context.markCommitted();
					dispatch({ id, type: 'tab-activated' });
				},
				signal: picking.signal,
			});
		} finally {
			context.signal.removeEventListener('abort', stop);
			registered.signal.removeEventListener('abort', stop);
		}
		if (picked === null || picking.signal.aborted) return { kind: 'cancelled' };
		if (!getState().tabs.tabs.some((tab) => tab.id === picked)) return SCOPE_CHANGED;
		context.markCommitted();
		const result = apply({ id: picked, type: 'tab-activated' });
		// VS Code's picker opens the editor and focuses it.
		focusOverlay(true);
		return result;
	};
	return [
		{ dispose: () => registered.abort() },
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: rowExecution,
				getAvailability: (_context, input) =>
					input.workspaceId === workspaceId ? ENABLED : HIDDEN,
				// Offered without its file, so a surface binds each file it lists, as Search's Files do.
				getDiscoveryAvailability: () => ENABLED,
				handler: {
					execute: (context, input) => {
						if (input.workspaceId !== workspaceId) return SCOPE_CHANGED;
						context.markCommitted();
						return open(input);
					},
				},
				// VS Code parity: opening an editor with its pinned, preserveFocus and selection options,
				// as vscode.open, the Explorer's open and Quick Open's do.
				id: FILE_OVERLAY_ACTION_IDS.openFile,
				input: fileOverlayOpenInput,
				title: fileOverlayMessages.openFile,
			}),
		),
		...PICKED_FILE_TAB_ACTIONS.map(({ id, pick, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: selectionExecution,
					getAvailability: rowAvailability,
					handler: {
						execute: (context) => {
							const picked = pick(getState().tabs);
							if (picked === undefined) return SCOPE_CHANGED;
							context.markCommitted();
							return apply({ id: picked, type: 'tab-activated' });
						},
					},
					id,
					input: noActionInput,
					title,
				}),
			),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: selectionExecution,
				getAvailability: (_context, input) =>
					getState().tabs.tabs[input.position - 1] === undefined ? HIDDEN : ENABLED,
				handler: {
					execute: (context, input) => {
						const tab = getState().tabs.tabs[input.position - 1];
						if (tab === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						return apply({ id: tab.id, type: 'tab-activated' });
					},
				},
				// VS Code parity: workbench.action.openEditorAtIndex1 to 9.
				id: WORKBENCH_ACTION_IDS.selectFileOverlayTabByPosition,
				input: workbenchTabPositionInput,
				title: fileOverlayMessages.positionEditor,
			}),
		),
		...FILE_TAB_PICKER_ACTIONS.map(({ activation, id, order, quickNavigate, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: selectionExecution,
					getAvailability: rowAvailability,
					handler: {
						// Held keys open the picker without its field and pick once let go. Run from
						// elsewhere, such as Action search, it shows the field and no key is held.
						execute: (context) => {
							const held = quickNavigate && context.source === 'keyboard';
							return pickTab(context, {
								activation,
								hideInput: held,
								order,
								quickNavigate: held ? quickNavigateKeys(id) : [],
							});
						},
					},
					id,
					input: noActionInput,
					title,
				}),
			),
		),
		...FILE_TAB_PICKER_NAVIGATIONS.map(({ direction, id, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => `${workspaceId}:picker`,
						mode: 'foreground',
					},
					// Offered only while the picker shows, so that Action search never lists them.
					getAvailability: () => (tabPicker.showing() ? ENABLED : HIDDEN),
					handler: {
						execute: (context) => {
							if (!tabPicker.navigate(direction, quickNavigateKeys(id))) return SCOPE_CHANGED;
							context.markCommitted();
							return { kind: 'completed' };
						},
					},
					id,
					input: noActionInput,
					title,
				}),
			),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => `${workspaceId}:reopen`,
					mode: 'foreground',
				},
				getAvailability: () => (getState().tabs.closed.length === 0 ? HIDDEN : ENABLED),
				handler: {
					execute: (context) => {
						if (getState().tabs.closed.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						return apply({ type: 'reopen-requested' });
					},
				},
				// VS Code parity: workbench.action.reopenClosedEditor.
				id: WORKBENCH_ACTION_IDS.reopenFileOverlayTab,
				input: noActionInput,
				title: fileOverlayMessages.reopenClosedEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution: rowExecution,
				getAvailability: () => ENABLED,
				handler: {
					execute: (context, place) => {
						context.markCommitted();
						// The lowest number no open tab's new file has, as VS Code numbers its untitled files.
						const { tabs } = getState().tabs;
						const taken = (name: string): boolean =>
							tabs.some((tab) => tab.input.kind === 'untitled' && tab.input.name === name);
						let number = 1;
						while (taken(untitledName(number))) number += 1;
						const input = { kind: 'untitled', name: untitledName(number) } as const;
						const result = apply({ input, preview: false, type: 'file-opened' });
						const row = getState().tabs;
						if (place !== undefined && row.activeId !== null) {
							dispatch({ id: row.activeId, index: row.tabs.length - 1, type: 'tab-moved' });
						}
						fileOpened();
						// VS Code opens the new file's editor pinned, with the keys.
						focusOverlay(true);
						return result;
					},
				},
				// VS Code parity: workbench.action.files.newUntitledFile.
				id: WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab,
				input: workbenchNewUntitledFileInput,
				title: fileOverlayMessages.newUntitledFile,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => workspaceId,
					mode: 'foreground',
				},
				getAvailability: () => {
					const { kind, tier } = frame.getMode();
					return kind === 'open' ? { checked: tier === 'full', kind: 'enabled' } : HIDDEN;
				},
				handler: {
					execute: (context) => {
						context.markCommitted();
						const before = frame.getMode();
						frame.dispatch({ type: 'full-toggled' });
						return frame.getMode() === before ? { kind: 'unchanged' } : { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.toggleMaximizeEditorGroup.
				id: WORKBENCH_ACTION_IDS.toggleFileOverlayFull,
				input: noActionInput,
				title: fileOverlayMessages.toggleFull,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				getAvailability: (_context, input) => (namedTab(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: (context, input) => {
						const tab = namedTab(input);
						if (tab === null) return SCOPE_CHANGED;
						context.markCommitted();
						const { id } = tab;
						const { open: opening, selection } = input;
						const result = apply(
							selection === undefined
								? { id, type: 'tab-activated' }
								: { id, selection, type: 'tab-selected' },
							...(opening?.pinned === true ? [{ id, type: 'tab-kept' } as const] : []),
						);
						if (opening !== undefined) {
							const keysLeftFileBar = fileOpened();
							focusOverlay(opening.focus || keysLeftFileBar);
						}
						return result;
					},
				},
				// No VS Code command names one editor; the nearest is workbench.action.openEditorAtIndex.
				id: WORKBENCH_ACTION_IDS.selectFileOverlayTab,
				input: workbenchFileOverlayTabSelectInput,
				title: fileOverlayMessages.showEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				getAvailability: (_context, input) => (namedTab(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: (context, input) => {
						const ids = actedTabs(input).map((tab) => tab.id);
						if (ids.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						// Without a named tab it is Close Editor from a key, which spares sticky tabs.
						const named = { ids, kind: input?.list === 'keys' ? 'active' : 'tabs' } as const;
						return close(input === undefined ? { kind: 'active' } : named, input);
					},
				},
				// VS Code parity: workbench.action.closeActiveEditor, or a tab's close button.
				id: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.closeEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				// VS Code's precondition: another tab to close.
				getAvailability: (_context, input) => {
					if (namedTab(input) === null) return HIDDEN;
					return getState().tabs.tabs.length === 1 ? DISABLED : ENABLED;
				},
				handler: {
					execute: (context, input) => {
						const keepIds = actedTabs(input).map((tab) => tab.id);
						if (keepIds.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						return close({ keepIds, kind: 'others' }, input);
					},
				},
				// VS Code parity: workbench.action.closeOtherEditors.
				id: WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.closeOtherEditors,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				// VS Code's precondition: a tab to the right.
				getAvailability: (_context, input) => {
					const tab = namedTab(input);
					if (tab === null) return HIDDEN;
					return getState().tabs.tabs.at(-1)?.id === tab.id ? DISABLED : ENABLED;
				},
				handler: {
					execute: (context, input) => {
						const tab = namedTab(input);
						if (tab === null) return SCOPE_CHANGED;
						context.markCommitted();
						return apply({ target: { id: tab.id, kind: 'right' }, type: 'close-requested' });
					},
				},
				// VS Code parity: workbench.action.closeEditorsToTheRight.
				id: WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.closeEditorsToTheRight,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: rowExecution,
				getAvailability: rowAvailability,
				handler: {
					execute: (context) => {
						if (getState().tabs.tabs.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						return apply({
							target: { keepIds: unsavedLists(), kind: 'saved' },
							type: 'close-requested',
						});
					},
				},
				// VS Code parity: workbench.action.closeUnmodifiedEditors.
				id: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
				input: noActionInput,
				title: fileOverlayMessages.closeSavedEditors,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: rowExecution,
				getAvailability: rowAvailability,
				handler: {
					execute: (context) => {
						if (getState().tabs.tabs.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						// Sticky tabs stay, as VS Code's Close All keeps them.
						return apply({ target: { kind: 'all' }, type: 'close-requested' });
					},
				},
				// VS Code parity: workbench.action.closeEditorsInGroup, and closeAllEditors with its one
				// editor group.
				id: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
				input: noActionInput,
				title: fileOverlayMessages.closeAllEditors,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: rowExecution,
				getAvailability: () =>
					getState().tabs.tabs.length === 0 && (floatingArea?.() ?? null) === null
						? HIDDEN
						: ENABLED,
				handler: {
					execute: async (context): Promise<ActionResult<void>> => {
						// A floating window closes whole: its Area's Tabs, which ask first, then the overlay's.
						const terminalContextId = floatingArea?.() ?? null;
						if (terminalContextId !== null) {
							const closing = actionRuntime.execute(
								WORKBENCH_ACTION_IDS.closeFloatingArea,
								{ terminalContextId },
								{ scope, source: context.source },
							);
							context.signal.addEventListener('abort', () => closing.cancel(), { once: true });
							const closed = await closing.completion;
							if (closed.kind === 'unchanged') return { kind: 'unchanged' };
							if (closed.kind !== 'completed') return closed;
							if (getState().tabs.tabs.length === 0) return { kind: 'completed' };
						}
						if (getState().tabs.tabs.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						// Every tab closes, sticky ones too, so the overlay closes with them.
						return apply({ target: { kind: 'overlay' }, type: 'close-requested' });
					},
				},
				// VS Code parity: workbench.action.closeAllGroups, with its one editor group.
				id: WORKBENCH_ACTION_IDS.closeFileOverlay,
				input: noActionInput,
				title:
					floatingArea === null
						? fileOverlayMessages.closeOverlay
						: workbenchMessages.floatingWindowClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				// VS Code's Keep Open is greyed for a tab that is not in preview, and left out while no file
				// opens in preview. Its keys have no such precondition, and keep a selected preview.
				getAvailability: (_context, input) => {
					if (!previews.previewsEnabled()) return HIDDEN;
					if (panelPreview(input) !== null) return ENABLED;
					const tab = namedTab(input);
					if (tab === null) return HIDDEN;
					const asked = input === undefined ? actedTabs(input) : [tab];
					return asked.some(({ preview }) => preview) ? ENABLED : DISABLED;
				},
				handler: {
					execute: (context, input) => {
						const kept = panelPreview(input) ?? actedTabs(input).find(({ preview }) => preview)?.id;
						if (kept === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						return apply({ id: kept, type: 'tab-kept' });
					},
				},
				// VS Code parity: workbench.action.keepEditor.
				id: WORKBENCH_ACTION_IDS.keepFileOverlayTab,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.keepEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: rowExecution,
				// VS Code offers it in the editor title's menu only.
				getAvailability: ({ source }) =>
					source === 'command-surface'
						? HIDDEN
						: { checked: previews.previewsEnabled(), kind: 'enabled' },
				handler: {
					execute: (context) => {
						context.markCommitted();
						previews.setPreviewsEnabled(!previews.previewsEnabled());
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.toggleKeepEditors.
				id: WORKBENCH_ACTION_IDS.toggleFileOverlayPreviewTabs,
				input: noActionInput,
				title: fileOverlayMessages.enablePreviewEditors,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				getAvailability: (_context, input) => (namedTab(input)?.sticky === true ? ENABLED : HIDDEN),
				handler: {
					execute: (context, input) => {
						const stuck = actedTabs(input).filter(({ sticky }) => sticky);
						if (stuck.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						return apply(...stuck.map(({ id }) => ({ id, type: 'tab-unstuck' }) as const));
					},
				},
				// VS Code parity: workbench.action.unpinEditor.
				id: WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.unpinEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				// Never offered together with Unpin Editor, so the two share their keys.
				getAvailability: (_context, input) =>
					namedTab(input)?.sticky === false ? ENABLED : HIDDEN,
				handler: {
					execute: (context, input) => {
						const loose = actedTabs(input).filter(({ sticky }) => !sticky);
						if (loose.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						return apply(...loose.map(({ id }) => ({ id, type: 'tab-stuck' }) as const));
					},
				},
				// VS Code parity: workbench.action.pinEditor.
				id: WORKBENCH_ACTION_IDS.pinFileOverlayTab,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.pinEditor,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: MARKDOWN_CATEGORY,
				execution: tabExecution,
				// The tab's menu offers it; Action search has the editor's own, which its text's language
				// offers, as VS Code's Command Palette does.
				getAvailability: (context, input) =>
					context.source === 'command-surface' || markdownFile(input) === null ? HIDDEN : ENABLED,
				handler: {
					execute: (context, input) => {
						const resource = markdownFile(input);
						const from = namedFileTab(getState().tabs, workspaceId, input)?.id;
						if (resource === null || from === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						return open({
							focus: true,
							from,
							markdownPreview: { kind: 'markdown-preview', locked: false, resource },
							preview: false,
							workspaceId,
						});
					},
				},
				// VS Code parity: markdown.showPreview on a tab.
				id: WORKBENCH_ACTION_IDS.openFileOverlayTabPreview,
				input: workbenchFileOverlayTabInput,
				title: markdownPreviewMessages.openPreview,
			}),
		),
		...(localFileHost === null
			? []
			: [
					typedRuntime.register(
						scope,
						defineAction({
							category: FILE_CATEGORY,
							execution: tabExecution,
							getAvailability: (_context, input) => (localFile(input) === null ? HIDDEN : ENABLED),
							handler: {
								execute: (context, input) => {
									const file = localFile(input);
									if (file === null) return SCOPE_CHANGED;
									// Each one a list names, as VS Code reveals each resource it acts on, of
									// this computer's files.
									const files =
										input?.others === undefined
											? [file]
											: actedFileTabs(getState().tabs, workspaceId, input).flatMap((tab) =>
													elsewhere(tab) ? [] : (fileOf(tab) ?? []),
												);
									context.markCommitted();
									for (const { path } of files) localFileHost.reveal(path);
									return { kind: 'completed' };
								},
							},
							// VS Code parity: revealFileInOS, which its tab menu and Command Palette offer,
							// and workbench.action.files.revealActiveFileInWindows, which its keys run.
							id: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
							input: workbenchFileOverlayTabInput,
							title: {
								...fileExplorerMessages.revealInOS,
								values: { system: localFileHost.system },
							},
						}),
					),
				]),
	];
}
