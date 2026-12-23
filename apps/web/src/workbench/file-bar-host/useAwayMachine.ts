import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { GraphAwayMachine } from '../../git-graph';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { THIS_COMPUTER } from './this-computer';

/**
 * How the machine of a Git graph stands while it is not connected, as its page in Settings › Machines
 * says it, with what its button there does about it. Null while it is, and while nobody knows.
 */
export function useAwayMachine(
	otherMachines: WorkbenchOtherMachines | undefined,
	machine: string,
): GraphAwayMachine | null {
	const intl = useOrchbeeIntl();
	const elsewhere = machine === THIS_COMPUTER ? undefined : otherMachines;
	const connections = elsewhere?.connections;
	const connection = React.useSyncExternalStore(
		connections?.subscribe ?? subscribeToNothing,
		() => connections?.read(machine) ?? null,
	);
	const name = React.useSyncExternalStore(
		elsewhere?.subscribe ?? subscribeToNothing,
		() => elsewhere?.getSnapshot().marks?.machines[machine]?.name ?? null,
	);
	return React.useMemo(() => {
		if (connection === null || connection.kind === 'connected') return null;
		if (connection.kind === 'deleted') {
			return { act: null, connecting: false, name: null, reason: null };
		}
		if (name === null) return null;
		if (connection.kind !== 'away') return { act: null, connecting: true, name, reason: null };
		const { action, reason } = connection;
		if (action === null) return { act: null, connecting: false, name, reason };
		const label =
			action.act === 'connect' ? intl.formatMessage(gitGraphMessages.awayConnect) : action.label;
		return {
			act: { label, onPress: () => connections?.act(machine, action.act) },
			connecting: false,
			name,
			reason,
		};
	}, [connection, connections, intl, machine, name]);
}
