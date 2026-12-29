import { useId, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import type { WorkbenchSidebarRowEnd } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import type {
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { AgentEndTime } from './components/agent-end-time/AgentEndTime';
import styles from './WorkspaceAgentEnd.module.css';

interface WorkspaceAgentEndProps {
	/** What the time counts to. */
	readonly clock: WorkbenchRunningClock;
	/** The machine the row's terminal runs on where that is not this computer. */
	readonly machine: WorkbenchMachineMark | null;
	readonly row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	/** What the person has every row show. */
	readonly shown: WorkbenchSidebarRowEnd;
}

/**
 * What an Agent's row shows after its title, as the person chose for the whole list: the machine it
 * runs on, how long its state has lasted and its product's mark, in that order. The mark stands at
 * the outer edge and the time beside it, each in a column of its own down the list, so a row without
 * one of them keeps its place as long as something stands before it. The machine is `@` alone until
 * the row is current, under the pointer or focused. A row with none of them, as a row whose terminal
 * runs no Agent has only the machine to show, leaves its whole width to the title.
 */
export function WorkspaceAgentEnd({
	clock,
	machine,
	row,
	shown,
}: WorkspaceAgentEndProps): ReactNode {
	const gradientPrefix = useId();
	const agent = row.kind === 'agent' ? row : null;
	const mark = shown.machine ? machine : null;
	const since = shown.time ? (agent?.since ?? null) : null;
	const product =
		shown.agent && agent !== null && hasAgentProductMark(agent.providerId)
			? agent.providerId
			: null;
	if (mark === null && since === null && product === null) return null;
	return (
		<span className={styles['end']} data-slot='workbench-sidebar-agent-end'>
			{mark === null ? null : <WorkbenchMachineMarkText besideGlyph folds lineEnd mark={mark} />}
			{!shown.time || (since === null && mark === null) ? null : (
				<span className={styles['time']} data-column={mark === null ? undefined : ''}>
					{since === null ? null : <AgentEndTime clock={clock} since={since} />}
				</span>
			)}
			{shown.agent ? (
				<span className={styles['product']}>
					{product === null ? null : (
						<AgentProviderIcon agents={[product]} gradientPrefix={gradientPrefix} />
					)}
				</span>
			) : null}
		</span>
	);
}
