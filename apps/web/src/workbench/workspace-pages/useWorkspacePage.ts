import {
	createTypedActionRuntime,
	type ActionExecutionContext,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import { findWorkspacePage, type WorkspacePageKind } from './findWorkspacePage';
import {
	registerWorkspacePageOpening,
	type OpenWorkspacePage,
	type WorkspacePage,
} from './registerWorkspacePageOpening';
import { WorkspacePageKeeper } from './WorkspacePageKeeper';

interface UseWorkspacePageOptions {
	readonly actionRuntime: ActionRuntime;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** Absent where the Session has no such page. */
	readonly open: OpenWorkspacePage | undefined;
	readonly page: WorkspacePage;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the page's commands are registered and run. */
	readonly scope: ActionScope;
	/** Shows the page in the window itself while that shows no Workspace; the same function always. */
	readonly showInWindow: (kind: WorkspacePageKind) => void;
}

export interface WorkspacePageDoor {
	/**
	 * Opens the page of the Workspace the window shows, or goes to it, or shows it in a window without a
	 * Workspace; absent where the Session has no such page.
	 */
	readonly openShown: ((source: ActionInvocationSource) => void) | undefined;
}

interface WorkspacePageView<Kept> extends WorkspacePageDoor {
	readonly keeper: WorkspacePageKeeper<Kept>;
}

/**
 * The window's side of a page a Workspace has one of: the Action that opens it, and what the window
 * keeps of each while it is in the layout.
 */
export function useWorkspacePage<Kept>({
	actionRuntime,
	beginTerminalHandover,
	floatingWindows,
	open,
	page,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	showInWindow,
}: UseWorkspacePageOptions): WorkspacePageView<Kept> {
	const [keeper] = React.useState(() => new WorkspacePageKeeper<Kept>());
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const offered = open !== undefined;
	const openLatest = useMemoizedFn(
		(context: ActionExecutionContext, workspaceId: string): ReturnType<OpenWorkspacePage> =>
			open?.(context, workspaceId) ?? Promise.resolve({ kind: 'unsupported' }),
	);
	React.useEffect(() => {
		if (!offered) return undefined;
		const registration = registerWorkspacePageOpening({
			beginTerminalHandover,
			floatingWindows,
			open: openLatest,
			page,
			projectWorkspaceRuntime,
			scope,
			showInWindow,
			typedRuntime,
		});
		return () => registration.dispose();
	}, [
		beginTerminalHandover,
		floatingWindows,
		offered,
		openLatest,
		page,
		projectWorkspaceRuntime,
		scope,
		showInWindow,
		typedRuntime,
	]);
	React.useEffect(
		() => projectWorkspaceRuntime.bindPageInputFocus(keeper.focus),
		[keeper, projectWorkspaceRuntime],
	);
	React.useEffect(
		() =>
			projectWorkspaceRuntime.subscribeTerminalTopology(() => {
				const held = new Set<string>();
				for (const { id } of projectWorkspaceRuntime.getSnapshot().workspaces) {
					const found = findWorkspacePage(projectWorkspaceRuntime, id, page.kind);
					if (found !== null) held.add(found.contentId);
				}
				keeper.retain(held);
			}),
		[keeper, page, projectWorkspaceRuntime],
	);
	const openShown = useMemoizedFn((source: ActionInvocationSource) => {
		reportActionOutcome(
			source,
			() => typedRuntime.execute(page.id, undefined, { scope, source }),
			page.messages.openPageFailed,
		);
	});
	return { keeper, openShown: offered ? openShown : undefined };
}
