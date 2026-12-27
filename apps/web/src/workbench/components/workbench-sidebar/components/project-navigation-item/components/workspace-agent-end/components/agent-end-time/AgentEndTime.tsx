import { useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchRunningClock } from '../../../../../../../../model/WorkbenchRunningClock';
import { formatAgentStateTimeShort } from '../../../../../../utils/agent-state-time';

interface AgentEndTimeProps {
	readonly clock: WorkbenchRunningClock;
	/** When the row's state began, in Unix milliseconds. */
	readonly since: number;
}

/**
 * How long a row's state has lasted, as its card writes it; nothing in its first minute. The row's
 * control says it in words, so it is not read out again.
 */
export function AgentEndTime({ clock, since }: AgentEndTimeProps): ReactNode {
	const read = (): string => formatAgentStateTimeShort(clock.time() - since);
	const text = useSyncExternalStore(clock.subscribe, read, read);
	return text === '' ? null : (
		<span aria-hidden='true' data-slot='workbench-sidebar-agent-time'>
			{text}
		</span>
	);
}
