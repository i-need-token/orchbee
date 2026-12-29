import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import type { processesPageMessages, usagePageMessages } from '@orchbee/i18n';

import { findWorkbenchWorkspace } from '../../project-workspace';
import {
	workbenchWorkspacePageOpenInput,
	type WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchWorkspacePageOpenInput,
} from '../actions/workbench-action-ids';
import { showWorkbenchClientTarget } from '../model/workbench-client-selection';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchWorkspacePageOpened } from '../types/workbench-workspace-page';
import { findWorkspacePage, type WorkspacePageKind } from './findWorkspacePage';

/** A page a Workspace has one of, and the Action that opens it. */
export interface WorkspacePage {
	readonly icon: WorkbenchActionMenuCommand['icon'];
	readonly id: (typeof WORKBENCH_ACTION_IDS)['openProcessesPage' | 'openUsagePage'];
	readonly kind: WorkspacePageKind;
	readonly messages: Pick<
		typeof processesPageMessages | typeof usagePageMessages,
		'openPage' | 'openPageFailed' | 'openPageKeywords' | 'title'
	>;
}

/** Opens the page of a Workspace that has none, or answers with the one another window opened. */
export type OpenWorkspacePage = (
	context: ActionExecutionContext,
	workspaceId: string,
) => Promise<ActionResult<WorkbenchWorkspacePageOpened>>;

interface RegisterWorkspacePageOpeningOptions {
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly open: OpenWorkspacePage;
	readonly page: WorkspacePage;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The Workspace it would open in is gone. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * Opening a page a Workspace has one of: opening it again goes to where it is, and a new one comes up
 * large in the Workspace's floating window. The page then takes the keyboard, unless the person went on
 * to something else meanwhile.
 */
export function registerWorkspacePageOpening({
	beginTerminalHandover,
	floatingWindows,
	open,
	page: { id, kind, messages },
	projectWorkspaceRuntime: runtime,
	scope,
	typedRuntime,
}: RegisterWorkspacePageOpeningOptions): ActionDisposable {
	/** The Workspace asked for, else the one the window shows; null while there is none. */
	const workspaceOf = (input: WorkbenchWorkspacePageOpenInput): string | null => {
		const { activeLocation } = runtime.getSnapshot();
		const workspaceId =
			input?.workspaceId ??
			(activeLocation.kind === 'workspace' ? activeLocation.workspaceId : undefined);
		return workspaceId !== undefined &&
			findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId) !== undefined
			? workspaceId
			: null;
	};
	const goTo = (workspaceId: string, page: WorkbenchWorkspacePageOpened): void => {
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
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: `${kind}-page`, title: messages.title },
			execution: {
				concurrency: 'reject-duplicate',
				concurrencyKey: () => id,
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
					let page = findWorkspacePage(runtime, workspaceId, kind);
					if (page === null) {
						const release = floatingWindows.expect();
						let opened: Awaited<ReturnType<OpenWorkspacePage>>;
						try {
							opened = await open(context, workspaceId);
						} finally {
							release();
						}
						if (opened.kind !== 'completed' && opened.kind !== 'unchanged') {
							// Nothing opened, so the keyboard goes back where the menu that asked found it.
							if (stays()) handover.complete();
							return opened;
						}
						page = opened.value ?? findWorkspacePage(runtime, workspaceId, kind);
					} else context.markCommitted();
					if (page === null || !stays()) return COMPLETED;
					goTo(workspaceId, page);
					handover.complete();
					return COMPLETED;
				},
			},
			id,
			input: workbenchWorkspacePageOpenInput,
			keywords: [messages.openPageKeywords],
			title: messages.openPage,
		}),
	);
}
