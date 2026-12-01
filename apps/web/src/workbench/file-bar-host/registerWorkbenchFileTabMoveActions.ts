import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileOverlayEvent, FileOverlayState } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabMoveInput,
	type WorkbenchActionCatalog,
} from '../actions/workbench-action-ids';

interface RegisterWorkbenchFileTabMoveActionsOptions {
	/** Applies an event to the shown Workspace's overlay. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	/** The shown Workspace's overlay now, read whenever an Action asks. */
	readonly getState: () => FileOverlayState;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; the tabs of another one do not move. */
	readonly workspaceId: string;
}

/** VS Code's Move Editor commands, which move the selected tabs along the row, one after another. */
interface FileTabMove {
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
		fromRight: false,
		// VS Code parity: workbench.action.moveEditorLeftInGroup.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabLeft,
		title: fileOverlayMessages.moveEditorLeft,
		to: (index) => index - 1,
	},
	{
		fromRight: true,
		// VS Code parity: workbench.action.moveEditorRightInGroup.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabRight,
		title: fileOverlayMessages.moveEditorRight,
		to: (index) => index + 1,
	},
	{
		fromRight: true,
		// VS Code parity: workbench.action.moveEditorToStart.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabToStart,
		title: fileOverlayMessages.moveEditorToStart,
		to: () => 0,
	},
	{
		fromRight: false,
		// VS Code parity: workbench.action.moveEditorToEnd.
		id: WORKBENCH_ACTION_IDS.moveFileOverlayTabToEnd,
		title: fileOverlayMessages.moveEditorToEnd,
		to: (_index, count) => count - 1,
	},
];

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};
/** The tabs are gone, or the overlay that showed them is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * VS Code's Move Editor commands on the tabs selected in the shown Workspace's overlay, and the drag of
 * tabs along its row. Each tab moves as VS Code moves the several it is given, one after another.
 */
export function registerWorkbenchFileTabMoveActions({
	dispatch,
	getState,
	scope,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileTabMoveActionsOptions): readonly ActionDisposable[] {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: () => `${workspaceId}:row`,
		mode: 'foreground',
	} as const;
	const move = (ids: readonly string[], to: FileTabMove['to']): ActionResult<void> => {
		const before = getState();
		for (const id of ids) {
			const { tabs } = getState().tabs;
			const index = tabs.findIndex((tab) => tab.id === id);
			if (index >= 0) dispatch({ id, index: to(index, tabs.length), type: 'tab-moved' });
		}
		return getState() === before ? { kind: 'unchanged' } : { kind: 'completed' };
	};
	return [
		// A move that would pass an end of the row leaves the tab there, as VS Code's does.
		...FILE_TAB_MOVES.map(({ fromRight, id, title, to }) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: VIEW_CATEGORY,
					execution,
					getAvailability: () => ({
						kind: getState().tabs.selected.length === 0 ? 'hidden' : 'enabled',
					}),
					handler: {
						execute: (context) => {
							const { selected } = getState().tabs;
							if (selected.length === 0) return SCOPE_CHANGED;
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
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: (_context, input) => ({
					kind: input.workspaceId === workspaceId ? 'enabled' : 'hidden',
				}),
				handler: {
					execute: (context, input) => {
						const { tabs } = getState().tabs;
						const moved = tabs.filter((tab) => input.tabIds.includes(tab.id));
						if (input.workspaceId !== workspaceId || moved.length === 0) return SCOPE_CHANGED;
						context.markCommitted();
						const before = tabs.findIndex((tab) => tab.id === input.before);
						let place = before < 0 ? tabs.length : before;
						// Each tab from the left of the place makes room for it there, and the next stands after it.
						return move(
							moved.map((tab) => tab.id),
							(index) => {
								if (index < place) place -= 1;
								place += 1;
								return place - 1;
							},
						);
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
