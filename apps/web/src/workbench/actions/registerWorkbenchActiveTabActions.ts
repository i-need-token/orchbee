import {
	defineAction,
	noActionInput,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchTabMessages } from '@orchbee/i18n';
import {
	getTabCloseTargets,
	TAB_STRIP_ACTION_IDS,
	TabStripOrientation,
	type TabCloseInput,
} from '@orchbee/tab-strip';

import type { WorkbenchRowInFront } from '../model/resolveWorkbenchRowInFront';
import { executePreparedDescendantAction } from './executePreparedDescendantAction';
import {
	prepareDescendantAction,
	type DescendantActionPreparation,
} from './prepareDescendantAction';
import { resolveActiveTabMovement } from './resolveActiveTabMovement';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchTerminalCreateInput,
} from './workbench-action-ids';

interface RegisterWorkbenchActiveTabActionsOptions {
	/** The row whose active Tab the commands are for. */
	readonly rowInFront: () => WorkbenchRowInFront;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** Names the place after the active Tab as the strip shows it: to its right, or below it. */
	readonly tabStripOrientation: TabStripOrientation;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

type ActiveTabActionId =
	| typeof WORKBENCH_ACTION_IDS.closeActiveTab
	| typeof WORKBENCH_ACTION_IDS.closeTabsAfterActive
	| typeof WORKBENCH_ACTION_IDS.createTabAfterActive
	| typeof WORKBENCH_ACTION_IDS.duplicateActiveTabs
	| typeof WORKBENCH_ACTION_IDS.moveActiveTabBackward
	| typeof WORKBENCH_ACTION_IDS.moveActiveTabForward;

/**
 * The lower Action, with its input, that a composite runs for the active Tab as it is now, or why
 * the active Tab offers none.
 */
type ActiveTabCommand =
	| { readonly actionId: string; readonly input: unknown }
	| { readonly unavailable: true };

/**
 * The commands the TUI's global menu offers for the current Tab. Each one reads the active Tab when it
 * is offered and again when it runs, then runs the Tab Strip or Workbench Action that already owns the
 * change, so availability, confirmation and the authority stay theirs.
 */
export function registerWorkbenchActiveTabActions({
	rowInFront,
	runtime,
	scope,
	tabStripOrientation,
	typedRuntime,
}: RegisterWorkbenchActiveTabActionsOptions): readonly ActionDisposable[] {
	const vertical = tabStripOrientation === TabStripOrientation.Vertical;
	const definition = (
		id: ActiveTabActionId,
		title: ActionMessageDescriptor,
		command: (row: WorkbenchRowInFront) => ActiveTabCommand,
	) => activeTabActionDefinition({ command, id, rowInFront, runtime, scope, title });
	return [
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.moveActiveTabBackward,
				workbenchTabMessages.moveActiveTabBackward,
				(row) => movement(row, 'backward'),
			),
		),
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.moveActiveTabForward,
				workbenchTabMessages.moveActiveTabForward,
				(row) => movement(row, 'forward'),
			),
		),
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.createTabAfterActive,
				vertical ? workbenchTabMessages.newTabBelow : workbenchTabMessages.newTabToRight,
				creationAfterActive,
			),
		),
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.duplicateActiveTabs,
				workbenchTabMessages.duplicateActiveTab,
				duplication,
			),
		),
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.closeActiveTab,
				workbenchTabMessages.closeActiveTab,
				closureOfActive,
			),
		),
		typedRuntime.register(
			scope,
			definition(
				WORKBENCH_ACTION_IDS.closeTabsAfterActive,
				vertical ? workbenchTabMessages.closeTabsBelow : workbenchTabMessages.closeTabsToRight,
				closureAfterActive,
			),
		),
	];
}

const UNAVAILABLE = { unavailable: true } as const;

function movement(
	{ shownId, tabs }: WorkbenchRowInFront,
	direction: 'backward' | 'forward',
): ActiveTabCommand {
	const input = resolveActiveTabMovement({
		activeTabId: shownId,
		direction,
		tabs: tabs.map(({ id, pinned }) => ({ id, pinned })),
	});
	// A Tab moves only among Tabs pinned as it is, so a lone one has nothing to pass.
	return input === null ? UNAVAILABLE : { actionId: TAB_STRIP_ACTION_IDS.moveTab, input };
}

/**
 * Joins the active Tab's group; a place inside the pinned Tabs is left to creation to refuse. A view
 * this window alone has is in no Area, so none is created after it.
 */
function creationAfterActive({ shownId, tabs }: WorkbenchRowInFront): ActiveTabCommand {
	const inArea = tabs.filter(({ kind }) => kind === 'tab');
	const index = inArea.findIndex(({ id }) => id === shownId);
	const active = inArea[index];
	if (active === undefined) return UNAVAILABLE;
	const input: WorkbenchTerminalCreateInput = { groupId: active.group, index: index + 1 };
	return { actionId: WORKBENCH_ACTION_IDS.createTerminal, input };
}

/** The selection when the active Tab belongs to it, otherwise the active Tab alone. */
function duplication(row: WorkbenchRowInFront): ActiveTabCommand {
	const tabIds = closeTargets(row)?.selected ?? [];
	return tabIds.length === 0
		? UNAVAILABLE
		: { actionId: TAB_STRIP_ACTION_IDS.duplicateTabs, input: { tabIds } };
}

/** The TUI's Close Tab…: the active Tab alone, whatever else is selected. */
function closureOfActive({ shownId }: WorkbenchRowInFront): ActiveTabCommand {
	if (shownId === null) return UNAVAILABLE;
	const input: TabCloseInput = { closeSource: 'non-ui', tabIds: [shownId] };
	return { actionId: TAB_STRIP_ACTION_IDS.closeTabs, input };
}

/** The Tab menu's own trailing set: pinned and selected Tabs stay, and the selection's last Tab bounds it. */
function closureAfterActive(row: WorkbenchRowInFront): ActiveTabCommand {
	const targets = closeTargets(row);
	if (targets === null) return UNAVAILABLE;
	const tabIds = targets.trailing;
	if (tabIds.length === 0) return UNAVAILABLE;
	const input: TabCloseInput = { closeSource: 'non-ui', tabIds };
	return { actionId: TAB_STRIP_ACTION_IDS.closeTabs, input };
}

function closeTargets({ selectedIds, shownId, tabs }: WorkbenchRowInFront) {
	return shownId === null ? null : getTabCloseTargets(tabs, selectedIds, shownId);
}

function activeTabActionDefinition<Id extends ActiveTabActionId>({
	command,
	id,
	rowInFront,
	runtime,
	scope,
	title,
}: {
	readonly command: (row: WorkbenchRowInFront) => ActiveTabCommand;
	readonly id: Id;
	readonly rowInFront: () => WorkbenchRowInFront;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly title: ActionMessageDescriptor;
}) {
	const prepare = (
		context: ActionAvailabilityContext | ActionExecutionContext,
	): DescendantActionPreparation => {
		const next = command(rowInFront());
		return 'unavailable' in next
			? { kind: 'unavailable' }
			: prepareDescendantAction({ ...next, context, runtime, scope });
	};
	return defineAction({
		category: {
			id: 'tabs',
			title: workbenchTabMessages.actionCategoryTabs,
		},
		execution: {
			concurrency: 'parallel',
			concurrencyKey: () => id,
			mode: 'foreground',
		},
		getAvailability: (context) => {
			const prepared = prepare(context);
			switch (prepared.kind) {
				case 'ready':
					return { kind: 'enabled' };
				case 'unavailable':
					return { kind: 'disabled', reason: prepared.reason };
				case 'hidden':
					return prepared;
			}
		},
		handler: {
			execute: async (context) => {
				const prepared = prepare(context);
				return prepared.kind === 'ready'
					? await executePreparedDescendantAction(context, runtime, prepared.invocation)
					: { code: 'active-tab-action-unavailable', kind: 'blocked' };
			},
		},
		id,
		input: noActionInput,
		title,
	});
}
