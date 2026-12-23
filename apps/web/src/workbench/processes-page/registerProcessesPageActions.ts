import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { processesPageMessages } from '@orchbee/i18n';

import { findWorkbenchWorkspace } from '../../project-workspace';
import {
	WORKBENCH_ACTION_IDS,
	workbenchProcessesPageOpenInput,
	workbenchProcessesPageTurnInput,
	type WorkbenchActionCatalog,
	type WorkbenchProcessesPageOpenInput,
} from '../actions/workbench-action-ids';
import { showWorkbenchClientTarget } from '../model/workbench-client-selection';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type {
	WorkbenchProcesses,
	WorkbenchProcessesContentOpened,
} from '../types/workbench-processes';
import { findWorkbenchProcessesPage } from './findWorkbenchProcessesPage';

interface RegisterProcessesPageActionsOptions {
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly processes: WorkbenchProcesses;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const CATEGORY = { id: 'processes-page', title: processesPageMessages.title };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The Workspace it would open in is gone. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * Opening the page of ports and processes, and turning it to its other category. A Workspace has one
 * page: opening it again goes to where it is, on the category it shows, and a new one comes up large
 * in the Workspace's floating window on the ports. The page then takes the keyboard, unless the person
 * went on to something else meanwhile.
 */
export function registerProcessesPageActions({
	beginTerminalHandover,
	floatingWindows,
	processes,
	projectWorkspaceRuntime: runtime,
	scope,
	typedRuntime,
}: RegisterProcessesPageActionsOptions): readonly ActionDisposable[] {
	/** The Workspace asked for, else the one the window shows; null while there is none. */
	const workspaceOf = (input: WorkbenchProcessesPageOpenInput): string | null => {
		const { activeLocation } = runtime.getSnapshot();
		const workspaceId =
			input?.workspaceId ??
			(activeLocation.kind === 'workspace' ? activeLocation.workspaceId : undefined);
		return workspaceId !== undefined &&
			findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId) !== undefined
			? workspaceId
			: null;
	};
	const goTo = (workspaceId: string, page: WorkbenchProcessesContentOpened): void => {
		const { contentId, panelId, tabId, terminalContextId } = page;
		if (floatingWindows.holdsArea(terminalContextId)) floatingWindows.show(workspaceId, 'area');
		showWorkbenchClientTarget(runtime, {
			contentId,
			kind: 'panel',
			panelId,
			tabId,
			terminalContextId,
		});
		runtime.enterArea(terminalContextId);
	};
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => WORKBENCH_ACTION_IDS.openProcessesPage,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => (workspaceOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context, input) => {
						const workspaceId = workspaceOf(input);
						if (workspaceId === null) return SCOPE_CHANGED;
						const origin = runtime.getSnapshot().activeLocation;
						const handover = beginTerminalHandover();
						const stays = (): boolean =>
							!context.signal.aborted &&
							handover.held() &&
							workbenchActiveLocationsEqual(origin, runtime.getSnapshot().activeLocation);
						let page = findWorkbenchProcessesPage(runtime, workspaceId);
						if (page === null) {
							const release = floatingWindows.expect();
							let opened: Awaited<ReturnType<WorkbenchProcesses['open']>>;
							try {
								opened = await processes.open(context, { view: 'ports', workspaceId });
							} finally {
								release();
							}
							if (opened.kind !== 'completed' && opened.kind !== 'unchanged') {
								// Nothing opened, so the keyboard goes back where the menu that asked found it.
								if (stays()) handover.complete();
								return opened;
							}
							page = opened.value ?? findWorkbenchProcessesPage(runtime, workspaceId);
						} else context.markCommitted();
						if (page === null || !stays()) return COMPLETED;
						goTo(workspaceId, page);
						handover.complete();
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.openProcessesPage,
				input: workbenchProcessesPageOpenInput,
				keywords: [processesPageMessages.openPageKeywords],
				title: processesPageMessages.openPage,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'replace-latest',
					concurrencyKey: ({ contentId }) => contentId,
					mode: 'foreground',
				},
				getAvailability: () => ENABLED,
				handler: { execute: (context, input) => processes.turn(context, input) },
				id: WORKBENCH_ACTION_IDS.turnProcessesPage,
				input: workbenchProcessesPageTurnInput,
				title: processesPageMessages.categoryLabel,
			}),
		),
	];
}
