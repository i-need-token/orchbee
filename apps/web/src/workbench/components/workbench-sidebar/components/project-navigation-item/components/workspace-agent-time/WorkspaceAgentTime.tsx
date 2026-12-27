import { useOrchbeeIntl } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import { formatAgentStateTimeWords } from '../../../../utils/agent-state-time';

interface WorkspaceAgentTimeProps {
	readonly clock: WorkbenchRunningClock;
	/** Names the element that says the time in words, which the row's control is described by. */
	readonly descriptionId: string;
	/** When the row's state began, in Unix milliseconds. */
	readonly since: number;
}

/**
 * How long an Agent row's state has lasted, in words that only describe the row's control: the
 * Sidebar's card shows the time, and the row's end where the person has it there. It draws again
 * only once its text changes.
 */
export function WorkspaceAgentTime({
	clock,
	descriptionId,
	since,
}: WorkspaceAgentTimeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const read = (): string => formatAgentStateTimeWords(intl, clock.time() - since);
	const text = useSyncExternalStore(clock.subscribe, read, read);
	if (text === '') return null;
	return (
		<span hidden id={descriptionId}>
			{text}
		</span>
	);
}
