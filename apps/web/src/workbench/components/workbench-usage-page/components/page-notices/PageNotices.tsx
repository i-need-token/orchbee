import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import type { MachineReading } from '../../model/UsageReports';
import styles from './PageNotices.module.css';

interface PageNoticesProps {
	readonly readings: readonly MachineReading[];
	readonly machineName: (machine: WorkbenchPlacement) => string;
}

const FAILURES: Readonly<Record<NonNullable<MachineReading['failure']>, MessageDescriptor>> = {
	denied: usagePageMessages.machineDenied,
	'machine-unreachable': usagePageMessages.machineUnreachable,
	unavailable: usagePageMessages.machineUnavailable,
	unsupported: usagePageMessages.machineTooOld,
};

/** What the numbers leave out of which machine, or show as it was before, and why. */
export function PageNotices({ machineName, readings }: PageNoticesProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return readings.map(({ failure, machine, report }) => {
		const waiting = failure === null && report === null;
		const unread = report?.unread ?? 0;
		if (failure === null && !waiting && unread === 0) return null;
		let message: MessageDescriptor = usagePageMessages.machineUnread;
		if (waiting) message = usagePageMessages.machineWaiting;
		if (failure !== null) message = FAILURES[failure];
		return (
			<p
				key={machine}
				className={styles['root']}
				data-waiting={waiting ? '' : undefined}
				role='status'
			>
				{intl.formatMessage(message, { count: unread, machine: machineName(machine) })}
			</p>
		);
	});
}
