import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';

import type { WorkbenchRowInFront } from '../model/resolveWorkbenchRowInFront';
import { executePreparedDescendantAction } from './executePreparedDescendantAction';
import type { DescendantActionPreparation } from './prepareDescendantAction';
import { prepareRowTabSelection } from './prepareRowTabSelection';
import {
	resolveAdjacentTabSelection,
	type AdjacentTabSelectionInput,
} from './resolveAdjacentTabSelection';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchTabPositionInput,
	workbenchTabPositionInput,
} from './workbench-action-ids';

interface RegisterWorkbenchTabSelectionActionsOptions {
	/** The row of Tabs in front now, which the commands go along. */
	readonly rowInFront: () => WorkbenchRowInFront;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

export function registerWorkbenchTabSelectionActions({
	rowInFront,
	runtime,
	scope,
	typedRuntime,
}: RegisterWorkbenchTabSelectionActionsOptions): readonly ActionDisposable[] {
	return [
		typedRuntime.register(
			scope,
			adjacentTabSelectionActionDefinition({
				direction: 'previous',
				id: WORKBENCH_ACTION_IDS.selectPreviousTab,
				rowInFront,
				runtime,
				scope,
				title: workbenchTabMessages.selectPreviousTab,
			}),
		),
		typedRuntime.register(
			scope,
			adjacentTabSelectionActionDefinition({
				direction: 'next',
				id: WORKBENCH_ACTION_IDS.selectNextTab,
				rowInFront,
				runtime,
				scope,
				title: workbenchTabMessages.selectNextTab,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: {
					id: 'navigation',
					title: workbenchMessages.actionCategoryNavigation,
				},
				execution: {
					concurrency: 'replace-latest',
					concurrencyKey: () => 'tab-selection-by-position',
					mode: 'foreground',
				},
				getAvailability: (context, input) =>
					availabilityOf(
						prepareTabPositionSelection({ context, input, rowInFront, runtime, scope }),
					),
				handler: {
					execute: async (context, input) => {
						const prepared = prepareTabPositionSelection({
							context,
							input,
							rowInFront,
							runtime,
							scope,
						});
						return prepared.kind === 'ready'
							? await executePreparedDescendantAction(context, runtime, prepared.invocation)
							: { code: 'tab-position-unavailable', kind: 'blocked' };
					},
				},
				id: WORKBENCH_ACTION_IDS.selectTabByPosition,
				input: workbenchTabPositionInput,
				title: workbenchTabMessages.selectTab,
			}),
		),
	];
}

function adjacentTabSelectionActionDefinition<
	Id extends
		| typeof WORKBENCH_ACTION_IDS.selectNextTab
		| typeof WORKBENCH_ACTION_IDS.selectPreviousTab,
>({
	direction,
	id,
	rowInFront,
	runtime,
	scope,
	title,
}: Omit<RegisterWorkbenchTabSelectionActionsOptions, 'typedRuntime'> & {
	readonly direction: AdjacentTabSelectionInput['direction'];
	readonly id: Id;
	readonly title: ActionMessageDescriptor;
}) {
	return defineAction({
		category: {
			id: 'navigation',
			title: workbenchMessages.actionCategoryNavigation,
		},
		execution: {
			concurrency: 'replace-latest',
			concurrencyKey: () => 'adjacent-tab-selection',
			mode: 'foreground',
		},
		getAvailability: (context) =>
			availabilityOf(
				prepareAdjacentTabSelection({ context, direction, rowInFront, runtime, scope }),
			),
		handler: {
			execute: async (context) => {
				const prepared = prepareAdjacentTabSelection({
					context,
					direction,
					rowInFront,
					runtime,
					scope,
				});
				return prepared.kind === 'ready'
					? await executePreparedDescendantAction(context, runtime, prepared.invocation)
					: { code: 'adjacent-tab-unavailable', kind: 'blocked' };
			},
		},
		id,
		input: noActionInput,
		title,
	});
}

function prepareAdjacentTabSelection({
	context,
	direction,
	rowInFront,
	runtime,
	scope,
}: {
	readonly context: ActionAvailabilityContext | ActionExecutionContext;
	readonly direction: AdjacentTabSelectionInput['direction'];
	readonly rowInFront: () => WorkbenchRowInFront;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}): DescendantActionPreparation {
	const { shownId, tabs } = rowInFront();
	const tabIds = tabs.map(({ id }) => id);
	const tabId = resolveAdjacentTabSelection({ activeTabId: shownId, direction, tabIds });
	const tab = tabs.find(({ id }) => id === tabId);
	return tab === undefined ? UNAVAILABLE : prepareRowTabSelection({ context, runtime, scope, tab });
}

function prepareTabPositionSelection({
	context,
	input,
	rowInFront,
	runtime,
	scope,
}: {
	readonly context: ActionAvailabilityContext | ActionExecutionContext;
	readonly input: WorkbenchTabPositionInput;
	readonly rowInFront: () => WorkbenchRowInFront;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}): DescendantActionPreparation {
	const tab = rowInFront().tabs[input.position - 1];
	return tab === undefined ? UNAVAILABLE : prepareRowTabSelection({ context, runtime, scope, tab });
}

const UNAVAILABLE = { kind: 'unavailable' } as const satisfies DescendantActionPreparation;

function availabilityOf(prepared: DescendantActionPreparation): ActionAvailability {
	switch (prepared.kind) {
		case 'ready':
			return { kind: 'enabled' };
		case 'unavailable':
			return { kind: 'disabled', reason: prepared.reason };
		case 'hidden':
			return prepared;
	}
}
