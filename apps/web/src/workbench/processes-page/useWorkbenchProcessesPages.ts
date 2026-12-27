import {
	createTypedActionRuntime,
	type ActionExecution,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchPortInput,
	type WorkbenchProcessInput,
	type WorkbenchServiceInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchAgentNavigationInput } from '../model/project-workbench-agent-overview';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { WorkbenchTerminalNames } from '../model/WorkbenchTerminalNames';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchWorkspaceAgentRowView } from '../types/workbench-agent-overview';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type { WorkbenchProcesses } from '../types/workbench-processes';
import type {
	WorkbenchProcessesPageCommand,
	WorkbenchProcessesPageCommands,
	WorkbenchProcessesPageHost,
} from '../types/workbench-processes-page';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchWebContents } from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from '../web-pages/findWorkbenchWebPage';
import { createWebPageAddressOpening } from '../web-pages/createWebPageAddressOpening';
import type { WorkbenchTerminalPage, WorkbenchWebPeekView } from '../web-pages/useWorkbenchWebPeek';
import { findWorkbenchProcessesPage } from './findWorkbenchProcessesPage';
import { ProcessesPageKeeper } from './ProcessesPageKeeper';
import { registerProcessesPageActions } from './registerProcessesPageActions';
import { registerServiceActions } from './registerServiceActions';
import { WorkbenchProcessesActivity } from './WorkbenchProcessesActivity';

interface UseWorkbenchProcessesPagesOptions {
	readonly actionRuntime: ActionRuntime;
	/** The sidebar's Agent rows, by Presentation, whose titles name their terminals. */
	readonly agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	/** Opens an address in the system browser; absent where the window has none. */
	readonly openExternal: ((url: string) => void) | undefined;
	/** Shows a terminal's page over the layout; null where the window shows no pages. */
	readonly openPage: WorkbenchWebPeekView['openPage'];
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly platform: WorkbenchShortcutPlatform;
	/** What runs in the Session's terminals; absent where the Session does not list it. */
	readonly processes: WorkbenchProcesses | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the page's commands are registered and run. */
	readonly scope: ActionScope;
	/** The Session's commands on web pages; absent where it has none. */
	readonly webContents: WorkbenchWebContents | undefined;
	/** Desktop's pages; null where the window shows none. */
	readonly webPages: WorkbenchWebPages | null;
}

interface WorkbenchProcessesPages {
	/** What the Panels show such a page with; null where the Session has none. */
	readonly host: WorkbenchProcessesPageHost | null;
	/**
	 * The row of a menu that opens a Workspace's page, or goes to it; absent where the Session has
	 * none.
	 */
	readonly menuRow:
		| ((workspaceId: string, source: ActionInvocationSource) => WorkbenchActionMenuCommand)
		| undefined;
	/** Opens the shown Workspace's page, or goes to it; absent where the Session has none. */
	readonly openShown: ((source: ActionInvocationSource) => void) | undefined;
}

const COMPLETED: ActionResult<void> = { kind: 'completed' };
const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const PAGE_REFUSED: ActionResult<void> = { failure: { code: 'peek-refused' }, kind: 'failed' };

const PORT_ACTIONS = {
	forward: WORKBENCH_ACTION_IDS.forwardPort,
	'stop-forwarding': WORKBENCH_ACTION_IDS.stopForwardingPort,
} as const;
const PROCESS_ACTIONS = {
	'copy-command': WORKBENCH_ACTION_IDS.copyProcessCommand,
	end: WORKBENCH_ACTION_IDS.endProcess,
} as const;
const SERVICE_ACTIONS = {
	'copy-address': WORKBENCH_ACTION_IDS.copyServiceAddress,
	open: WORKBENCH_ACTION_IDS.openService,
	stop: WORKBENCH_ACTION_IDS.stopService,
	'system-browser': WORKBENCH_ACTION_IDS.openServiceInSystemBrowser,
} as const;

/** Runs a command whose row shows how it goes, so the window says nothing else of it. */
function runShownOnRow(start: () => ActionExecution<void>): void {
	start().completion.catch(() => undefined);
}

/**
 * The window's side of the pages of ports and processes: their commands, what each keeps while it is
 * in the layout, and the names of the terminals they list. A page reads what runs only while a Panel
 * shows it.
 */
export function useWorkbenchProcessesPages({
	actionRuntime,
	agentRows,
	beginTerminalHandover,
	floatingWindows,
	navigateAgent,
	openExternal,
	openPage,
	otherMachines,
	platform,
	processes,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	webContents,
	webPages,
}: UseWorkbenchProcessesPagesOptions): WorkbenchProcessesPages {
	const [keeper] = React.useState(() => new ProcessesPageKeeper());
	const [activity] = React.useState(() => new WorkbenchProcessesActivity());
	React.useEffect(() => () => activity.dispose(), [activity]);
	const terminals = React.useMemo(
		() => new WorkbenchTerminalNames(projectWorkspaceRuntime),
		[projectWorkspaceRuntime],
	);
	React.useEffect(() => terminals.nameAgents(agentRows), [agentRows, terminals]);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const showsPages = openPage !== null;
	const openInPeek = useMemoizedFn(
		async (page: WorkbenchTerminalPage): Promise<ActionResult<void>> => {
			const opening = await openPage?.(page);
			switch (opening?.kind) {
				case 'opened':
					return COMPLETED;
				// The person stayed on the page the Peek showed, or opened another meanwhile.
				case 'withdrawn':
					return CANCELLED;
				case 'busy':
				case 'refused':
				case undefined:
					return PAGE_REFUSED;
			}
		},
	);
	React.useEffect(() => {
		if (processes === undefined) return undefined;
		const registrations = [
			...registerProcessesPageActions({
				beginTerminalHandover,
				floatingWindows,
				processes,
				projectWorkspaceRuntime,
				scope,
				typedRuntime,
			}),
			...registerServiceActions({
				activity,
				clipboard: { writeText: (text) => navigator.clipboard.writeText(text) },
				openExternal,
				openInPage:
					webContents === undefined || webPages === null
						? null
						: createWebPageAddressOpening(projectWorkspaceRuntime, webContents, webPages),
				openPage: showsPages ? openInPeek : null,
				processes,
				scope,
				terminals: terminals.getSnapshot,
				typedRuntime,
			}),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [
		activity,
		beginTerminalHandover,
		floatingWindows,
		openExternal,
		openInPeek,
		processes,
		projectWorkspaceRuntime,
		scope,
		showsPages,
		terminals,
		typedRuntime,
		webContents,
		webPages,
	]);
	React.useEffect(
		() => projectWorkspaceRuntime.bindPageInputFocus(keeper.focus),
		[keeper, projectWorkspaceRuntime],
	);
	React.useEffect(
		() =>
			projectWorkspaceRuntime.subscribeTerminalTopology(() => {
				const shown = new Set<string>();
				for (const { id } of projectWorkspaceRuntime.getSnapshot().workspaces) {
					const page = findWorkbenchProcessesPage(projectWorkspaceRuntime, id);
					if (page !== null) shown.add(page.contentId);
				}
				keeper.retain(shown);
			}),
		[keeper, projectWorkspaceRuntime],
	);

	const goToTerminal = useMemoizedFn(
		({ presentationId, workspaceId }: Omit<WorkbenchAgentNavigationInput, 'terminal'>) =>
			navigateAgent({ presentationId, terminal: true, workspaceId }),
	);
	const commands = React.useMemo<WorkbenchProcessesPageCommands>(() => {
		const from = (source: ActionInvocationSource) => ({ scope, source });
		/** A command's row or button; null while the Action is hidden. */
		const command = (
			resolved: { readonly availability: { readonly kind: string } } | null,
			run: (source: ActionInvocationSource) => void,
		): WorkbenchProcessesPageCommand | null =>
			resolved === null || resolved.availability.kind === 'hidden'
				? null
				: { disabled: resolved.availability.kind === 'disabled', run };
		return {
			goToTerminal,
			openInPage: (contentId, service, source) => {
				reportActionOutcome(
					source,
					() =>
						typedRuntime.execute(
							WORKBENCH_ACTION_IDS.openServiceInPage,
							{ ...service, contentId },
							from(source),
						),
					webPageMessages.newWebPageFailed,
				);
			},
			port: (name, input: WorkbenchPortInput) => {
				const id = PORT_ACTIONS[name];
				return command(typedRuntime.resolveAction(id, input, from('button')), (source) =>
					runShownOnRow(() => typedRuntime.execute(id, input, from(source))),
				);
			},
			process: (name, input: WorkbenchProcessInput) => {
				const id = PROCESS_ACTIONS[name];
				return command(typedRuntime.resolveAction(id, input, from('button')), (source) => {
					const start = () => typedRuntime.execute(id, input, from(source));
					if (name === 'end') runShownOnRow(start);
					else reportActionOutcome(source, start);
				});
			},
			service: (name, input: WorkbenchServiceInput) => {
				// Where the window shows no pages, Open is the system browser's.
				if (name === 'system-browser' && !showsPages) return null;
				const id = SERVICE_ACTIONS[name];
				return command(typedRuntime.resolveAction(id, input, from('button')), (source) => {
					const start = () => typedRuntime.execute(id, input, from(source));
					if (name === 'copy-address') reportActionOutcome(source, start);
					else if (name === 'open' && showsPages) {
						reportActionOutcome(source, start, webPageMessages.newWebPageFailed);
					} else runShownOnRow(start);
				});
			},
			turn: (contentId, view, source) => {
				reportActionOutcome(source, () =>
					typedRuntime.execute(
						WORKBENCH_ACTION_IDS.turnProcessesPage,
						{ contentId, view },
						from(source),
					),
				);
			},
		};
	}, [goToTerminal, reportActionOutcome, scope, showsPages, typedRuntime]);
	const intl = useOrchbeeIntl();
	/** Opens the page of the Workspace asked for, else the shown one's. */
	const open = (workspaceId: string | null, source: ActionInvocationSource): void => {
		reportActionOutcome(
			source,
			() =>
				typedRuntime.execute(
					WORKBENCH_ACTION_IDS.openProcessesPage,
					workspaceId === null ? undefined : { workspaceId },
					{ scope, source },
				),
			processesPageMessages.openPageFailed,
		);
	};
	const menuRow = useMemoizedFn(
		(workspaceId: string, source: ActionInvocationSource): WorkbenchActionMenuCommand => ({
			icon: 'plug',
			id: 'open-processes-page',
			kind: 'command',
			label: intl.formatMessage(processesPageMessages.openPage),
			onSelect: () => open(workspaceId, source),
		}),
	);
	const openShown = useMemoizedFn((source: ActionInvocationSource) => open(null, source));
	const workspaceOf = useMemoizedFn(
		(contentId: string): string | null =>
			projectWorkspaceRuntime
				.getSnapshot()
				.workspaces.find(
					({ id }) =>
						findWorkbenchProcessesPage(projectWorkspaceRuntime, id)?.contentId === contentId,
				)?.id ??
			findWorkbenchWebPage(projectWorkspaceRuntime, contentId)?.workspaceId ??
			null,
	);
	const { bindFocus, modelOf } = keeper;
	const host = React.useMemo<WorkbenchProcessesPageHost | null>(
		() =>
			processes === undefined
				? null
				: {
						activity,
						bindFocus,
						commands,
						modelOf,
						otherMachines,
						platform,
						processes,
						terminals,
						workspaceOf,
					},
		[
			activity,
			bindFocus,
			commands,
			modelOf,
			otherMachines,
			platform,
			processes,
			terminals,
			workspaceOf,
		],
	);
	return {
		host,
		menuRow: processes === undefined ? undefined : menuRow,
		openShown: processes === undefined ? undefined : openShown,
	};
}
