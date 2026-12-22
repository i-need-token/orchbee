import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileOverlayEvent, FileOverlayState } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { FileTabTarget, FileTabTargets } from './file-overlay-tab-targets';

interface RegisterWorkbenchFileTabCloseActionsOptions {
	/** Runs the Action that closes the floating window's Area. */
	readonly actionRuntime: Pick<ActionRuntime, 'execute'>;
	/** Applies an event to the shown Workspace's overlay and carries out what it asks of the Workbench. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	/**
	 * The Area of Tabs in the Workspace's floating window now, which closes with the overlay's own
	 * tabs there, or null for none; null itself where the overlay is a pop-up of its own.
	 */
	readonly floatingArea: (() => string | null) | null;
	/** Whether the shown overlay's active tab takes the keys once the overlay shows the change. */
	readonly focusOverlay: (focus: boolean) => void;
	/** The shown Workspace's overlay now, read whenever an Action asks. */
	readonly getState: () => FileOverlayState;
	readonly scope: ActionScope;
	readonly targets: FileTabTargets;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The tabs that list files with unsaved edits, which Close Saved keeps as VS Code's does. */
	readonly unsavedLists: () => readonly string[];
	/** The Workspace whose overlay shows. */
	readonly workspaceId: string;
}

/** The Actions that close tabs of a row beside the one named, or the row's as a whole. */
interface FileTabRowClose {
	/**
	 * For one about a tab, whether the row has none it could close beside it, pinned or not, where VS
	 * Code greys it; null for one about the row as a whole, which VS Code never greys.
	 */
	readonly alone:
		| ((row: readonly FileTabTarget[], input: WorkbenchFileOverlayTabInput) => boolean)
		| null;
	readonly id:
		| typeof WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs
		| typeof WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight
		| typeof WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs
		| typeof WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs;
	/** The tabs of the row it closes, of which the pinned ones stay. */
	readonly takes: (
		row: readonly FileTabTarget[],
		input: WorkbenchFileOverlayTabInput,
	) => readonly FileTabTarget[];
	readonly title: ActionMessageDescriptor;
}

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * VS Code's Close Editor and its like, the close of the overlay whole, and Reopen Closed Editor. A
 * close takes the tabs that Panels show with the overlay's own, asks once about what is unsaved among
 * them, and Reopen Closed Editor brings them all back together.
 */
export function registerWorkbenchFileTabCloseActions({
	actionRuntime,
	dispatch,
	floatingArea,
	focusOverlay,
	getState,
	scope,
	targets,
	typedRuntime,
	unsavedLists,
	workspaceId,
}: RegisterWorkbenchFileTabCloseActionsOptions): readonly ActionDisposable[] {
	const tabExecution = {
		concurrency: 'parallel',
		concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
			input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
		mode: 'foreground',
	} as const;
	/** Applies the events and says whether they changed the overlay. */
	const apply = (...events: readonly FileOverlayEvent[]): ActionResult<void> => {
		const before = getState();
		for (const event of events) dispatch(event);
		return getState() === before ? UNCHANGED : { kind: 'completed' };
	};
	/** The active tab where the overlay's own row holds it; null for a Panel's. */
	const activeOwn = (): string | null => {
		const { activeId, tabs } = getState().tabs;
		const active = tabs.find(({ id }) => id === activeId);
		return active === undefined || active.panel === true ? null : active.id;
	};
	/** Asks for a close; VS Code's group gives the keys to what it shows next, and a list's close too. */
	const close = (
		target: Extract<FileOverlayEvent, { readonly type: 'close-requested' }>['target'],
		input: WorkbenchFileOverlayTabInput,
	): ActionResult<void> => {
		const { activeId } = getState().tabs;
		const result = apply({ target, type: 'close-requested' });
		const next = activeOwn();
		const shown = next !== null && next !== activeId && getState().mode.kind === 'open';
		if (shown && input?.list !== undefined) focusOverlay(true);
		return result;
	};
	const closeTabs = (
		tabs: readonly FileTabTarget[],
		input: WorkbenchFileOverlayTabInput,
	): ActionResult<void> =>
		tabs.length === 0
			? UNCHANGED
			: close({ ids: tabs.map(({ tab }) => tab.id), kind: 'tabs' }, input);
	/** The tabs of the row that are not among those a list or a selection names with the tab. */
	const others = (
		row: readonly FileTabTarget[],
		input: WorkbenchFileOverlayTabInput,
	): readonly FileTabTarget[] => {
		const named = new Set(targets.acted(input).map(({ tab }) => tab));
		return row.filter(({ tab }) => !named.has(tab));
	};
	/** The tabs after the one named, of which the files in one split Tab stand in the same place. */
	const toTheRight = (
		row: readonly FileTabTarget[],
		input: WorkbenchFileOverlayTabInput,
	): readonly FileTabTarget[] => {
		const named = targets.named(input);
		const at = row.findIndex(({ tab }) => tab === named?.tab);
		const tabId = named?.place?.tabId;
		return row.slice(at + 1).filter(({ place }) => place === null || place.tabId !== tabId);
	};
	const rowCloses: readonly FileTabRowClose[] = [
		{
			alone: (row) => row.length <= 1,
			// VS Code parity: workbench.action.closeOtherEditors.
			id: WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs,
			takes: others,
			title: fileOverlayMessages.closeOtherEditors,
		},
		{
			alone: (row, input) => toTheRight(row, input).length === 0,
			// VS Code parity: workbench.action.closeEditorsToTheRight.
			id: WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight,
			takes: toTheRight,
			title: fileOverlayMessages.closeEditorsToTheRight,
		},
		{
			alone: null,
			// VS Code parity: workbench.action.closeUnmodifiedEditors.
			id: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
			takes: (row) => {
				const lists = unsavedLists();
				return row.filter(({ tab }) => !tab.unsaved && !lists.includes(tab.id));
			},
			title: fileOverlayMessages.closeSavedEditors,
		},
		{
			alone: null,
			// VS Code parity: workbench.action.closeEditorsInGroup, and closeAllEditors for a list of every
			// file.
			id: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
			takes: (row) => row,
			title: fileOverlayMessages.closeAllEditors,
		},
	];
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: tabExecution,
				getAvailability: (_context, input) => ({
					kind: targets.named(input) === null ? 'hidden' : 'enabled',
				}),
				handler: {
					execute: (context, input) => {
						const acted = targets.acted(input);
						const [named] = acted;
						if (named === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						// Without a named tab it is Close Editor from a key, which spares the overlay's own
						// pinned tabs, as VS Code's does, and so does a list's. A pinned Tab closes with its
						// key as it does everywhere in the window.
						if (input === undefined && named.place === null)
							return close({ kind: 'active' }, input);
						const spared = input?.list === 'keys';
						return closeTabs(
							acted.filter(({ place, sticky }) => !spared || !sticky || place !== null),
							input,
						);
					},
				},
				// VS Code parity: workbench.action.closeActiveEditor, or a tab's close button.
				id: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.closeEditor,
			}),
		),
		...rowCloses.map(({ alone, id, takes, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) => {
						const row = targets.row(input);
						if (row.length === 0) return { kind: 'hidden' };
						if (alone === null) return { kind: 'enabled' };
						if (targets.named(input) === null) return { kind: 'hidden' };
						return { kind: alone(row, input) ? 'disabled' : 'enabled' };
					},
					handler: {
						execute: (context, input) => {
							if (alone !== null && targets.named(input) === null) return SCOPE_CHANGED;
							// Pinned tabs stay, as VS Code's closes of a row keep them.
							const closing = takes(targets.row(input), input).filter(({ sticky }) => !sticky);
							context.markCommitted();
							// A file open for a look that such a close keeps stays from then on, as VS Code's
							// commands keep theirs.
							const kept =
								alone === null ? [] : targets.acted(input).filter(({ preview }) => preview);
							apply(...kept.map(({ tab }) => ({ id: tab.id, type: 'tab-kept' }) as const));
							return closeTabs(closing, input);
						},
					},
					id,
					input: workbenchFileOverlayTabInput,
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
					concurrencyKey: () => `${workspaceId}:row`,
					mode: 'foreground',
				},
				getAvailability: () => ({
					kind:
						getState().tabs.tabs.every(({ panel }) => panel === true) &&
						(floatingArea?.() ?? null) === null
							? 'hidden'
							: 'enabled',
				}),
				handler: {
					execute: async (context): Promise<ActionResult<void>> => {
						const isEmpty = (): boolean =>
							getState().tabs.tabs.every(({ panel }) => panel === true);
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
							if (closed.kind === 'unchanged') return UNCHANGED;
							if (closed.kind !== 'completed') return closed;
							if (isEmpty()) return { kind: 'completed' };
						}
						if (isEmpty()) return SCOPE_CHANGED;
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
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => `${workspaceId}:reopen`,
					mode: 'foreground',
				},
				getAvailability: () => ({
					kind: getState().tabs.closed.length === 0 ? 'hidden' : 'enabled',
				}),
				handler: {
					execute: (context) => {
						if (getState().tabs.closed.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						const before = activeOwn();
						const result = apply({ type: 'reopen-requested' });
						// The tab that comes back takes the keys, as VS Code's does; a Panel's file does once
						// it stands again.
						const reopened = activeOwn();
						if (reopened !== null && reopened !== before) focusOverlay(true);
						return result;
					},
				},
				// VS Code parity: workbench.action.reopenClosedEditor.
				id: WORKBENCH_ACTION_IDS.reopenFileOverlayTab,
				input: noActionInput,
				title: fileOverlayMessages.reopenClosedEditor,
			}),
		),
	];
}
