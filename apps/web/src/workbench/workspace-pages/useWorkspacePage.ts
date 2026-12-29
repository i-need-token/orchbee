import {
	createTypedActionRuntime,
	type ActionExecutionContext,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type {
	WorkbenchActionCatalog,
	WorkbenchWorkspacePageOpenInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchWorkspacePageRow } from '../types/workbench-workspace-page';
import { findWorkspacePage } from './findWorkspacePage';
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
}

/** What opens a Workspace's page, or goes to it; absent where the Session has no such page. */
export interface WorkspacePageDoors {
	/** The row of a menu, for the Workspace it stands for. */
	readonly menuRow: WorkbenchWorkspacePageRow | undefined;
	/** Opens the page of the Workspace the window shows. */
	readonly openShown: ((source: ActionInvocationSource) => void) | undefined;
}

interface WorkspacePageView<Kept> extends WorkspacePageDoors {
	readonly keeper: WorkspacePageKeeper<Kept>;
}

/**
 * The window's side of a page a Workspace has one of: the Action that opens it with the doors to it, and
 * what the window keeps of each while it is in the layout.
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
}: UseWorkspacePageOptions): WorkspacePageView<Kept> {
	const intl = useOrchbeeIntl();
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
	const openFor = (input: WorkbenchWorkspacePageOpenInput, source: ActionInvocationSource): void => {
		reportActionOutcome(
			source,
			() => typedRuntime.execute(page.id, input, { scope, source }),
			page.messages.openPageFailed,
		);
	};
	const menuRow = useMemoizedFn(
		(workspaceId: string, source: ActionInvocationSource): WorkbenchActionMenuCommand => ({
			icon: page.icon,
			id: `open-${page.kind}-page`,
			kind: 'command',
			label: intl.formatMessage(page.messages.openPage),
			onSelect: () => openFor({ workspaceId }, source),
		}),
	);
	const openShown = useMemoizedFn((source: ActionInvocationSource) => openFor(undefined, source));
	return {
		keeper,
		menuRow: offered ? menuRow : undefined,
		openShown: offered ? openShown : undefined,
	};
}
