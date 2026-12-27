import { useOrchbeeIntl } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import {
	formatAgentStateTimeShort,
	formatAgentStateTimeWords,
} from '../../../../utils/agent-state-time';
import styles from './WorkspaceAgentTime.module.css';

interface WorkspaceAgentTimeProps {
	readonly clock: WorkbenchRunningClock;
	/** Names the element that says the time in words, which the row's control is described by. */
	readonly descriptionId: string;
	/** When the row's state began, in Unix milliseconds. */
	readonly since: number;
}

/**
 * How long an Agent row's state has lasted, at the row's very end, so the rows' times read as one
 * column down the list. It draws again only once its text changes.
 */
export function WorkspaceAgentTime({
	clock,
	descriptionId,
	since,
}: WorkspaceAgentTimeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const read = (): string => formatAgentStateTimeShort(clock.time() - since);
	const text = useSyncExternalStore(clock.subscribe, read, read);
	if (text === '') return null;
	return (
		<>
			<span aria-hidden='true' className={styles['time']} data-slot='workbench-sidebar-agent-time'>
				{text}
			</span>
			<span hidden id={descriptionId}>
				{formatAgentStateTimeWords(intl, clock.time() - since)}
			</span>
		</>
	);
}
