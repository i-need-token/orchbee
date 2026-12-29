import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchMachineConnections } from '../../../../types/workbench-other-machines';
import type { WorkbenchProcessesMachine } from '../../../../types/workbench-processes';
import { subscribeToNothing } from '../../../../utils/subscribeToNothing';
import { LOCAL_MACHINE } from '../../model/page-machines';
import { LateNotice } from '../../../late-notice/LateNotice';
import { PageNotice } from '../../../page-notice/PageNotice';

interface PageNoticesProps {
	readonly connections: WorkbenchMachineConnections | undefined;
	/** The machines of which something is listed, from before where one is out of reach. */
	readonly listed: ReadonlySet<string>;
	readonly machines: readonly WorkbenchProcessesMachine[];
	readonly nameOf: (machine: string) => string;
}

/**
 * What the list cannot say of a machine by its rows: that it is out of reach, with the button that
 * connects it, that it is still being read, or that some of it cannot be listed.
 */
export function PageNotices({
	connections,
	listed,
	machines,
	nameOf,
}: PageNoticesProps): React.ReactNode {
	return machines
		.filter(({ partial, state }) => state.kind !== 'current' || partial === true)
		.map((machine) => (
			<MachineNotice
				key={machine.machine}
				connections={connections}
				listed={listed.has(machine.machine)}
				machine={machine}
				name={nameOf(machine.machine)}
			/>
		));
}

interface MachineNoticeProps {
	readonly connections: WorkbenchMachineConnections | undefined;
	readonly listed: boolean;
	readonly machine: WorkbenchProcessesMachine;
	readonly name: string;
}

function MachineNotice({
	connections,
	listed,
	machine: { machine, state },
	name,
}: MachineNoticeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const connection = React.useSyncExternalStore(
		connections?.subscribe ?? subscribeToNothing,
		() => connections?.read(machine) ?? null,
	);
	const place = { here: String(machine === LOCAL_MACHINE), machine: name };
	switch (state.kind) {
		case 'current':
			return <PageNotice text={intl.formatMessage(processesPageMessages.machinePartial, place)} />;
		case 'reading':
			return <LateNotice text={intl.formatMessage(processesPageMessages.machineReading, place)} />;
		case 'unsupported':
			return <PageNotice text={intl.formatMessage(processesPageMessages.machineTooOld, place)} />;
		case 'unreachable':
			break;
	}
	// Each new try keeps the line's shape, so nothing moves while the machine stays away.
	const connecting = connection?.kind === 'connecting';
	const away = connection?.kind === 'away' ? connection : null;
	const offered = connecting ? ({ act: 'connect' } as const) : (away?.action ?? null);
	return (
		<PageNotice
			action={
				offered === null
					? null
					: {
							disabled: connecting,
							label:
								offered.act === 'connect'
									? intl.formatMessage(processesPageMessages.machineConnect)
									: offered.label,
							onPress: () => connections?.act(machine, offered.act),
						}
			}
			reason={
				connecting
					? intl.formatMessage(processesPageMessages.machineConnecting)
					: (away?.reason ?? null)
			}
			text={intl.formatMessage(
				listed
					? processesPageMessages.machineUnreachable
					: processesPageMessages.machineUnreachableNothing,
				{ machine: name },
			)}
		/>
	);
}
