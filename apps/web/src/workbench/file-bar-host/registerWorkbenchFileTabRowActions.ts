import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';
import { TAB_STRIP_ACTION_IDS } from '@orchbee/tab-strip';

import { isFileTabInRow, type FileOverlayEvent, type FileOverlayState } from '../../file-overlay';
import { executePreparedDescendantAction } from '../actions/executePreparedDescendantAction';
import {
	prepareDescendantAction,
	type DescendantActionPreparation,
} from '../actions/prepareDescendantAction';
import { prepareRowTabSelection } from '../actions/prepareRowTabSelection';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	workbenchFileOverlayTabMoveInput,
	workbenchTabPositionInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchRowInFront } from '../model/resolveWorkbenchRowInFront';
import type { FileTabTargets } from './file-overlay-tab-targets';

interface RegisterWorkbenchFileTabRowActionsOptions {
	/** Runs the Actions of the rows of Tabs that hold the Panels' files. */
	readonly actionRuntime: ActionRuntime;
	/** Applies an event to the shown Workspace's overlay. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	/** The shown Workspace's overlay now, read whenever an Action asks. */
	readonly getState: () => FileOverlayState;
	/**
	 * The row of Tabs in front, along which the next and the previous editor are where the Workspace is
	 * laid out in Areas; null where the overlay is a pop-up with a row of its own.
	 */
	readonly rowInFront: (() => WorkbenchRowInFront) | null;
	readonly scope: ActionScope;
	readonly targets: FileTabTargets;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; the tabs of another one do not move. */
	readonly workspaceId: string;
}

/** The tabs of the row that Open Next Editor and its like go along, left to right. */
interface TabRow {
	readonly ids: readonly string[];
	/** Null while the row shows none. */
	readonly shownId: string | null;
}

/** The Actions that show a tab they pick from the row by its place. */
interface PickedFileTabAction {
	readonly id:
		| typeof WORKBENCH_ACTION_IDS.selectLastFileOverlayTab
		| typeof WORKBENCH_ACTION_IDS.selectNextFileOverlayTab
		| typeof WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab;
	/** The tab to show from the row as it is now. */
	readonly pick: (row: TabRow) => string | undefined;
	readonly title: ActionMessageDescriptor;
}

/**
 * Open Next Editor and Open Previous Editor go round the row, as VS Code's do within its one editor
 * group; Open Last Editor shows the last tab.
 */
const PICKED_FILE_TAB_ACTIONS: readonly PickedFileTabAction[] = [
	{
		// VS Code parity: workbench.action.nextEditor.
		id: WORKBENCH_ACTION_IDS.selectNextFileOverlayTab,
		pick: ({ ids, shownId }) => ids[(ids.findIndex((id) => id === shownId) + 1) % ids.length],
		title: fileOverlayMessages.nextEditor,
	},
	{
		// VS Code parity: workbench.action.previousEditor.
		id: WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab,
		pick: ({ ids, shownId }) => {
			const index = ids.findIndex((id) => id === shownId);
			return ids[index <= 0 ? ids.length - 1 : index - 1];
		},
		title: fileOverlayMessages.previousEditor,
	},
	{
		// VS Code parity: workbench.action.lastEditorInGroup.
		id: WORKBENCH_ACTION_IDS.selectLastFileOverlayTab,
		pick: ({ ids }) => ids.at(-1),
		title: fileOverlayMessages.lastEditor,
	},
];

/**
 * VS Code's Move Editor commands, which move the selected tabs along the row of an overlay that is a
 * pop-up of its own, one after another, or the one Tab along the row of a Workspace laid out in Areas.
 */
interface FileTabMove {
	/** Where the Tab moves in a row of an Area or a floating window. */
	readonly direction: 'first' | 'last' | 'next' | 'previous';
	/** Moves the rightmost selected tab first, so that none of them passes another. */
	readonly fromRight: boolean;
	readonly id:
		| typeof WORKBENCH_ACTION_IDS.moveFileOverlayTabLeft
		| typeof WORKBENCH_ACTION_IDS.moveFileOverlayTabRight
		| typeof WORKBENCH_ACTION_IDS.moveFileOverlayTabToEnd
		| typeof WORKBENCH_ACTION_IDS.moveFileOverlayTabToStart;
	readonly title: ActionMessageDescriptor;
	/** The place a tab moves to from its own in a row of `count` tabs; the ends stop it. */
	readonly to: (index: number, count: number) => number;
}

const FILE_TAB_MOVES: readonly FileTabMove[] = [
	{
		direction: 'previous',
		fromRight: false,
		// VS Code parity: workbench.action.moveEditorLeftInGroup.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabLeft,
		title: fileOverlayMessages.moveEditorLeft,
		to: (index) => index - 1,
	},
	{
		direction: 'next',
		fromRight: true,
		// VS Code parity: workbench.action.moveEditorRightInGroup.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabRight,
		title: fileOverlayMessages.moveEditorRight,
		to: (index) => index + 1,
	},
	{
		direction: 'first',
		fromRight: true,
		// VS Code parity: workbench.action.moveEditorToStart.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabToStart,
		title: fileOverlayMessages.moveEditorToStart,
		to: () => 0,
	},
	{
		direction: 'last',
		fromRight: false,
		// VS Code parity: workbench.action.moveEditorToEnd.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabToEnd,
		title: fileOverlayMessages.moveEditorToEnd,
		to: (_index, count) => count - 1,
	},
];

/** Pin Editor and Unpin Editor, of which a tab is offered one, so the two share their keys. */
const FILE_TAB_PINS = [
	{
		// VS Code parity: workbench.action.pinEditor.
		id: WORKBENCH_ACTION_IDS.pinFileOverlayTab,
		pinned: true,
		title: fileOverlayMessages.pinEditor,
	},
	{
		// VS Code parity: workbench.action.unpinEditor.
		id: WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
		pinned: false,
		title: fileOverlayMessages.unpinEditor,
	},
] as const;

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};
/** The tabs are gone, or the overlay that showed them is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * VS Code's commands along a row of editors: those that show the next, the previous, the last or a
 * numbered one, move and pin the ones the person works in, and the drag of tabs along the overlay's own
 * row. In a Workspace laid out in Areas they act on the row in front, whatever its Tabs show, and a
 * Panel's file moves and pins with its Tab, through the Actions of the row that holds it. Those are read
 * as an Action runs alone, because finding them asks every Action whether it is available.
 */
export function registerWorkbenchFileTabRowActions({
	actionRuntime,
	dispatch,
	getState,
	rowInFront,
	scope,
	targets,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileTabRowActionsOptions): readonly ActionDisposable[] {
	const rowExecution = {
		concurrency: 'parallel',
		concurrencyKey: () => `${workspaceId}:row`,
		mode: 'foreground',
	} as const;
	const selectionExecution = {
		concurrency: 'parallel',
		concurrencyKey: () => `${workspaceId}:selection`,
		mode: 'foreground',
	} as const;
	/** Applies the events and says whether they changed the overlay. */
	const apply = (...events: readonly FileOverlayEvent[]): ActionResult<void> => {
		const before = getState();
		for (const event of events) dispatch(event);
		return getState() === before ? { kind: 'unchanged' } : { kind: 'completed' };
	};
	const run = (
		context: ActionExecutionContext,
		prepared: DescendantActionPreparation,
	): Promise<ActionResult<void>> | ActionResult<void> =>
		prepared.kind === 'ready'
			? executePreparedDescendantAction(context, actionRuntime, prepared.invocation)
			: SCOPE_CHANGED;
	const runInRow = (
		context: ActionExecutionContext,
		actionId: string,
		input: unknown,
	): Promise<ActionResult<void>> | ActionResult<void> =>
		run(
			context,
			prepareDescendantAction({ actionId, context, input, runtime: actionRuntime, scope }),
		);
	const tabRow = (): TabRow => {
		if (rowInFront === null) {
			const { activeId, tabs } = getState().tabs;
			return { ids: tabs.map(({ id }) => id), shownId: activeId };
		}
		const { shownId, tabs } = rowInFront();
		return { ids: tabs.map(({ id }) => id), shownId };
	};
	const show = (
		context: ActionExecutionContext,
		id: string | undefined,
	): Promise<ActionResult<void>> | ActionResult<void> => {
		if (id === undefined) return SCOPE_CHANGED;
		if (rowInFront === null) {
			context.markCommitted();
			return apply({ id, type: 'tab-activated' });
		}
		const tab = rowInFront().tabs.find((each) => each.id === id);
		return tab === undefined
			? SCOPE_CHANGED
			: run(context, prepareRowTabSelection({ context, runtime: actionRuntime, scope, tab }));
	};
	/** The tabs of the overlay's own row, which lead those that Panels show or docked rows hold. */
	const ownIds = (): readonly string[] =>
		getState().tabs.tabs.flatMap((tab) => (isFileTabInRow(tab) ? [tab.id] : []));
	/** Moves tabs along the overlay's own row, one after another. */
	const move = (ids: readonly string[], to: FileTabMove['to']): ActionResult<void> => {
		const before = getState();
		for (const id of ids) {
			const row = ownIds();
			const index = row.indexOf(id);
			if (index >= 0) dispatch({ id, index: to(index, row.length), type: 'tab-moved' });
		}
		return getState() === before ? { kind: 'unchanged' } : { kind: 'completed' };
	};
	return [
		...PICKED_FILE_TAB_ACTIONS.map(({ id, pick, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: selectionExecution,
					// The window's own Next Tab goes along the same row there, and Action search lists it.
					getAvailability: ({ source }) => ({
						kind:
							pick(tabRow()) === undefined || (rowInFront !== null && source === 'command-surface')
								? 'hidden'
								: 'enabled',
					}),
					handler: { execute: (context) => show(context, pick(tabRow())) },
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
				getAvailability: (_context, input) => ({
					kind: tabRow().ids[input.position - 1] === undefined ? 'hidden' : 'enabled',
				}),
				handler: {
					execute: (context, input) => show(context, tabRow().ids[input.position - 1]),
				},
				// VS Code parity: workbench.action.openEditorAtIndex1 to 9.
				id: WORKBENCH_ACTION_IDS.selectFileOverlayTabByPosition,
				input: workbenchTabPositionInput,
				title: fileOverlayMessages.positionEditor,
			}),
		),
		// A move that would pass an end of the row leaves the tab there, as VS Code's does.
		...FILE_TAB_MOVES.map(({ direction, fromRight, id, title, to }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: rowExecution,
					getAvailability: () => ({
						kind: targets.named(undefined) === null ? 'hidden' : 'enabled',
					}),
					handler: {
						execute: (context) => {
							const target = targets.named(undefined);
							if (target === null) return SCOPE_CHANGED;
							const { place, tab } = target;
							if (place !== null || rowInFront !== null) {
								const input = { direction, tabId: place?.tabId ?? tab.id };
								return runInRow(context, TAB_STRIP_ACTION_IDS.moveTab, input);
							}
							const { selected } = getState().tabs;
							context.markCommitted();
							return move(fromRight ? [...selected].reverse() : selected, to);
						},
					},
					id,
					input: noActionInput,
					title,
				}),
			),
		),
		...FILE_TAB_PINS.map(({ id, pinned, title }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
							`${workspaceId}:${input?.tabId ?? 'active'}`,
						mode: 'foreground',
					},
					getAvailability: (_context, input) => ({
						kind: targets.named(input)?.sticky === !pinned ? 'enabled' : 'hidden',
					}),
					handler: {
						execute: async (context, input): Promise<ActionResult<void>> => {
							const changing = targets.acted(input).filter(({ sticky }) => sticky !== pinned);
							if (changing.length === 0) return SCOPE_CHANGED;
							const own = changing.filter(({ place }) => place === null);
							if (own.length > 0) context.markCommitted();
							const type = pinned ? 'tab-stuck' : 'tab-unstuck';
							let result = apply(...own.map(({ tab }) => ({ id: tab.id, type }) as const));
							// Each Tab in its own row, and once where it shows several of the files.
							for (const tabId of new Set(changing.flatMap(({ place }) => place?.tabId ?? []))) {
								const change = { pinned, tabIds: [tabId] };
								const changed = await runInRow(context, TAB_STRIP_ACTION_IDS.setTabsPinned, change);
								if (result.kind !== 'completed') result = changed;
							}
							return result;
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
				execution: rowExecution,
				getAvailability: (_context, input) => ({
					kind: input.workspaceId === workspaceId ? 'enabled' : 'hidden',
				}),
				handler: {
					execute: (context, input) => {
						const row = ownIds();
						const moved = row.filter((id) => input.tabIds.includes(id));
						if (input.workspaceId !== workspaceId || moved.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						const before = row.findIndex((id) => id === input.before);
						let place = before < 0 ? row.length : before;
						// Each tab from the left of the place makes room for it there, and the next stands after it.
						return move(moved, (index) => {
							if (index < place) place -= 1;
							place += 1;
							return place - 1;
						});
					},
				},
				// VS Code parity: dragging tabs along the row, which moves each as its moveActiveEditor
				// command does with a position.
				id: WORKBENCH_ACTION_IDS.moveFileOverlayTab,
				input: workbenchFileOverlayTabMoveInput,
				title: fileOverlayMessages.moveEditor,
			}),
		),
	];
}
