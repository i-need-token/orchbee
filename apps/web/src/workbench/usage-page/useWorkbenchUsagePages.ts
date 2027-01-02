import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { terminalSettingsMessages, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	readWorkbenchUsageChart,
	type WorkbenchLayoutStorage,
	type WorkbenchUsageChart,
	writeWorkbenchUsageChart,
} from '../../workbench-layout-storage';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchLimits } from '../types/workbench-limits';
import type {
	WorkbenchMachineMark,
	WorkbenchOtherMachines,
} from '../types/workbench-other-machines';
import type {
	UsageOutcome,
	UsageQuestion,
	WorkbenchPlacement,
	WorkbenchUsage,
} from '../types/workbench-usage';
import type { UsagePageSource, WorkbenchUsagePageHost } from '../types/workbench-usage-page';
import type { WorkspacePageKind } from '../workspace-pages/findWorkspacePage';
import type { WorkspacePage } from '../workspace-pages/registerWorkspacePageOpening';
import { useWorkspacePage, type WorkspacePageDoor } from '../workspace-pages/useWorkspacePage';

interface UseWorkbenchUsagePagesOptions {
	readonly actionRuntime: ActionRuntime;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** Where the device keeps how the charts look. */
	readonly layoutStorage: WorkbenchLayoutStorage | undefined;
	/** What the accounts may still use; absent where the person does not have Orchbee show it. */
	readonly limits: WorkbenchLimits | undefined;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the page's command is registered and run. */
	readonly scope: ActionScope;
	/** Shows the page in the window itself while that shows no Workspace; the same function always. */
	readonly showInWindow: (kind: WorkspacePageKind) => void;
	/** What the Agents used on each machine; absent where the Session does not ask for it. */
	readonly usage: WorkbenchUsage | undefined;
}

interface WorkbenchUsagePages extends WorkspacePageDoor {
	/** What the Panels show such a page with; null where the Session has none. */
	readonly host: WorkbenchUsagePageHost | null;
}

const USAGE_PAGE: WorkspacePage = {
	id: WORKBENCH_ACTION_IDS.openUsagePage,
	kind: 'usage',
	messages: usagePageMessages,
};
/** The first characters a machine no longer saved goes by. */
const SHORT_IDENTITY = 8;

/** The window's side of the usage pages: the command that opens one, and what each asks with. */
export function useWorkbenchUsagePages({
	actionRuntime,
	beginTerminalHandover,
	floatingWindows,
	layoutStorage,
	limits,
	otherMachines,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	showInWindow,
	usage,
}: UseWorkbenchUsagePagesOptions): WorkbenchUsagePages {
	const intl = useOrchbeeIntl();
	const { keeper, openShown } = useWorkspacePage<UsagePageSource>({
		actionRuntime,
		beginTerminalHandover,
		floatingWindows,
		open:
			usage === undefined
				? undefined
				: (context, workspaceId) => usage.open(context, { workspaceId }),
		page: USAGE_PAGE,
		projectWorkspaceRuntime,
		reportActionOutcome,
		scope,
		showInWindow,
	});
	const ask = useMemoizedFn(
		(
			machine: WorkbenchPlacement,
			question: UsageQuestion,
			signal: AbortSignal,
		): Promise<UsageOutcome> =>
			usage?.ask(machine, question, signal) ??
			Promise.reject(new Error('The Session has no usage page.')),
	);
	const machineMark = useMemoizedFn((machine: WorkbenchPlacement): WorkbenchMachineMark | null => {
		if (machine === 'local') return null;
		const mark = otherMachines?.getSnapshot().marks?.machines[machine];
		return mark ?? { color: null, name: machine.slice(0, SHORT_IDENTITY) };
	});
	const machineName = useMemoizedFn(
		(machine: WorkbenchPlacement): string =>
			machineMark(machine)?.name ??
			intl.formatMessage(terminalSettingsMessages.pageMachinesThisComputer),
	);
	const machineOrder = useMemoizedFn((): readonly string[] =>
		Object.keys(otherMachines?.getSnapshot().marks?.machines ?? {}),
	);
	const [chart, setChart] = React.useState(() => readWorkbenchUsageChart(layoutStorage));
	const onChart = useMemoizedFn((next: WorkbenchUsageChart) => {
		setChart(next);
		writeWorkbenchUsageChart(layoutStorage, next);
	});
	const offered = usage !== undefined;
	const { bindFocus, of } = keeper;
	const host = React.useMemo<WorkbenchUsagePageHost | null>(
		() =>
			offered
				? {
						bindFocus,
						chart,
						limits,
						onChart,
						otherMachines,
						sourceOf: (contentId) =>
							of(contentId, () => ({ ask, machineMark, machineName, machineOrder })),
					}
				: null,
		[
			ask,
			bindFocus,
			chart,
			limits,
			machineMark,
			machineName,
			machineOrder,
			of,
			offered,
			onChart,
			otherMachines,
		],
	);
	return { host, openShown };
}
