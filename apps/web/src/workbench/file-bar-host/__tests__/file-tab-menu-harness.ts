import {
	ActionRuntime,
	createTypedActionRuntime,
	defineAction,
	type ActionMessageDescriptor,
} from '@orchbee/actions';
import {
	createOrchbeeIntl,
	fileExplorerMessages,
	fileOverlayMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import {
	FileOverlayRegistry,
	fileTabFile,
	type FileOverlayEvent,
	type FileOverlayMenuEntry,
	type FileOverlayOpenFile,
	type FileOverlayStore,
	type FileOverlayTitleActions,
} from '../../../file-overlay';
import { FileSessionRegistry, MemoryFileSessionPort } from '../../../file-session';
import type { VirtualTreeMenuGroup } from '../../../virtual-tree';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
} from '../../actions/workbench-action-ids';
import { buildOpenEditorsMenu } from '../buildOpenEditorsMenu';
import {
	buildFileOverlayTitleActions,
	buildFileTabMenuEntries,
	fileOverlayMenuCommands,
} from '../file-overlay-menus';
import { createFileTabTargets } from '../file-overlay-tab-targets';
import { registerWorkbenchFileComparisonActions } from '../registerWorkbenchFileComparisonActions';
import { registerWorkbenchFileOverlayActions } from '../registerWorkbenchFileOverlayActions';
import { registerWorkbenchFileTabCloseActions } from '../registerWorkbenchFileTabCloseActions';
import { registerWorkbenchFileTabPathActions } from '../registerWorkbenchFileTabPathActions';
import { registerWorkbenchFileTabRowActions } from '../registerWorkbenchFileTabRowActions';
import { registerWorkbenchReopenWithAction } from '../registerWorkbenchReopenWithAction';
import { WorkbenchFileComparisons } from '../WorkbenchFileComparisons';

export const WORKSPACE_ID = 'workspace-1';

/** The shown Workspace's overlay with its Actions, and the menus for any of its tabs. */
export interface FileTabMenuHarness {
	readonly comparisons: WorkbenchFileComparisons;
	/** What the Actions put on the clipboard. */
	readonly copied: readonly string[];
	/** Runs Copy Relative Path in the menu of a Panel's title, which names a tab's file from `folder`. */
	readonly copyRelativePathFromTitle: (tabId: string, folder: string) => void;
	readonly menu: (tabId: string) => readonly FileOverlayMenuEntry[];
	/** The opens the comparisons asked for. */
	readonly opened: readonly Parameters<FileOverlayOpenFile>[0][];
	readonly openEditorsMenu: (
		tabId: string,
		others: readonly string[],
	) => readonly VirtualTreeMenuGroup[];
	/** The files shown in the system's file manager and in the Explorer. */
	readonly revealed: readonly string[];
	/** Every run of a menu's item. */
	readonly runs: readonly Promise<unknown>[];
	readonly store: FileOverlayStore;
	readonly titleActions: (tabId: string) => FileOverlayTitleActions;
}

export function createFileTabMenuHarness(): FileTabMenuHarness {
	const intl = createOrchbeeIntl('en-US');
	const registry = new FileOverlayRegistry();
	const store = registry.store(WORKSPACE_ID);
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	const typedRuntime = createTypedActionRuntime<WorkbenchActionCatalog>(runtime);
	const copied: string[] = [];
	const opened: Parameters<FileOverlayOpenFile>[0][] = [];
	const revealed: string[] = [];
	const comparisons = new WorkbenchFileComparisons({
		openFile: (input) => {
			opened.push(input);
			return {
				cancel: () => undefined,
				completion: Promise.resolve({ kind: 'completed' }),
				executionId: 'open',
				getSnapshot: () => {
					throw new Error('A comparison read how its open went.');
				},
				subscribe: () => ({ dispose: () => undefined }),
			};
		},
		readIntl: () => intl,
		tabsOf: () => ({ dispatch: () => undefined, store }),
	});
	const tabs = () => store.state.getState().tabs;
	registerWorkbenchFileComparisonActions({
		comparisons,
		scope,
		tabs,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	registerWorkbenchReopenWithAction({
		reopen: () => Promise.resolve({ kind: 'cancelled' }),
		scope,
		tabs,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	const sessions = new MemoryFileSessionPort();
	sessions.setRoot(WORKSPACE_ID, '/work');
	registerWorkbenchFileTabPathActions({
		clipboard: {
			lineBreak: '\n',
			writeText: (text) => {
				copied.push(text);
				return Promise.resolve();
			},
		},
		revealInExplorer: ({ path }) => revealed.push(`explorer ${path}`),
		scope,
		sessions: new FileSessionRegistry(sessions),
		tabs,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	// The overlay's saves register these, offered for every tab whose text they can save.
	for (const id of [
		WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved,
		WORKBENCH_ACTION_IDS.revertFileOverlayTab,
		WORKBENCH_ACTION_IDS.saveFileOverlayTab,
		WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
	] as const) {
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'file', title: fileOverlayMessages.categoryFile },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'save',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: { execute: () => ({ kind: 'completed' }) },
				id,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.save,
			}),
		);
	}
	const common = {
		actionRuntime: runtime,
		dispatch: (event: FileOverlayEvent) => {
			store.dispatch(event);
		},
		getState: store.state.getState,
		scope,
		targets: createFileTabTargets({ areas: null, getTabs: tabs, workspaceId: WORKSPACE_ID }),
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	};
	registerWorkbenchFileOverlayActions({
		...common,
		elsewhere: () => false,
		fileOpened: () => false,
		focusOverlay: () => undefined,
		frame: {
			dispatch: (event) => {
				store.dispatch(event);
			},
			getMode: () => store.state.getState().mode,
			subscribe: store.state.subscribe,
		},
		machineOfTerminal: () => undefined,
		// Desktop's file manager on Windows, whose name VS Code's titles below carry.
		localFileHost: {
			arrivingPaths: () => Promise.resolve(null),
			openFiles: () => Promise.resolve(null),
			reveal: (path) => revealed.push(`system ${path}`),
			saveAs: () => Promise.resolve(null),
			system: 'windows',
		},
		openings: store.openings,
		previews: registry,
		rowHolds: () => false,
		quickNavigateKeys: () => [],
		tabPicker: {
			navigate: () => false,
			pick: () => Promise.resolve(null),
			showing: () => false,
		},
		untitledName: (number) => `Untitled-${String(number)}`,
	});
	registerWorkbenchFileTabCloseActions({
		...common,
		floatingArea: null,
		focusOverlay: () => undefined,
		unsavedLists: () => [],
	});
	registerWorkbenchFileTabRowActions({ ...common, rowInFront: null });
	const runs: Promise<unknown>[] = [];
	const options = (tabId: string) => ({
		// The English labels, which are VS Code's titles.
		formatMessage: (descriptor: MessageDescriptor, values: ActionMessageDescriptor['values']) =>
			intl.formatMessage(descriptor, values),
		report: (_source: unknown, start: () => { readonly completion: Promise<unknown> }) => {
			runs.push(start().completion);
		},
		scope,
		severalSelected: tabs().selected.length > 1,
		shortcutLabelForAction: () => undefined,
		tabId,
		typedRuntime,
		unsaved: tabs().tabs.find((tab) => tab.id === tabId)?.unsaved === true,
		workspaceId: WORKSPACE_ID,
	});
	return {
		comparisons,
		copied,
		copyRelativePathFromTitle: (tabId, folder) => {
			const row = {
				actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
				label: fileExplorerMessages.copyRelativePath,
				target: 'tab',
			} as const;
			const title = { ...options(tabId), folder, others: [] };
			for (const { run } of fileOverlayMenuCommands([row], 'context-menu', title)) run();
		},
		menu: (tabId) => buildFileTabMenuEntries(options(tabId)),
		opened,
		openEditorsMenu: (tabId, others) => {
			const tab = tabs().tabs.find(({ id }) => id === tabId);
			if (tab === undefined) return [];
			const image = fileTabFile(tab.input)?.resource.path.endsWith('.png') === true;
			const editor = image ? 'image-preview' : 'text-editor';
			return buildOpenEditorsMenu({ editor, others, tab }, options(tabId));
		},
		revealed,
		runs,
		store,
		titleActions: (tabId) => buildFileOverlayTitleActions(options(tabId)),
	};
}
