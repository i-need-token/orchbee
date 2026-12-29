import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { terminalSettingsMessages, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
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
import type { WorkspacePage } from '../workspace-pages/registerWorkspacePageOpening';
import { useWorkspacePage, type WorkspacePageDoors } from '../workspace-pages/useWorkspacePage';

interface UseWorkbenchUsagePagesOptions {
	readonly actionRuntime: ActionRuntime;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the page's command is registered and run. */
	readonly scope: ActionScope;
	/** What the Agents used on each machine; absent where the Session does not ask for it. */
	readonly usage: WorkbenchUsage | undefined;
}

interface WorkbenchUsagePages extends WorkspacePageDoors {
	/** What the Panels show such a page with; null where the Session has none. */
	readonly host: WorkbenchUsagePageHost | null;
}

const USAGE_PAGE: WorkspacePage = {
	icon: 'graph',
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
	otherMachines,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	usage,
}: UseWorkbenchUsagePagesOptions): WorkbenchUsagePages {
	const intl = useOrchbeeIntl();
	const { keeper, menuRow, openShown } = useWorkspacePage<UsagePageSource>({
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
	const offered = usage !== undefined;
	const { bindFocus, of } = keeper;
	const host = React.useMemo<WorkbenchUsagePageHost | null>(
		() =>
			offered
				? {
						bindFocus,
						otherMachines,
						sourceOf: (contentId) => of(contentId, () => ({ ask, machineMark, machineName })),
					}
				: null,
		[ask, bindFocus, machineMark, machineName, of, offered, otherMachines],
	);
	return { host, menuRow, openShown };
}
