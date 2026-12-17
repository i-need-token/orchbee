import { expect, it, vi } from 'vitest';

import type {
	TerminalSettingsMachineIntent,
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../../terminal-settings-surface';
import { machineConnections } from '../machineConnections';

type Machine = TerminalSettingsMachinesView['machines'][number];
type Act = NonNullable<Machine['action']>['act'];

/** The saved machines, as `show` last reported them, and what was asked of them. */
function savedMachines() {
	let view: TerminalSettingsMachinesView | null = null;
	const request = vi.fn<(intent: TerminalSettingsMachineIntent) => void>();
	const machines: TerminalSettingsMachines = {
		getSnapshot: () => view,
		request,
		showCapacity: () => () => undefined,
		subscribe: () => () => undefined,
	};
	const show = (
		machine: Pick<Machine, 'state' | 'status'> & { readonly act: Act | null },
		notice: TerminalSettingsMachinesView['notice'] = null,
	): void => {
		const { act, state, status } = machine;
		view = {
			catalog: 'read',
			machines: [
				{ action: act === null ? null : { act, label: act }, machine: 'devbox', state, status },
			],
			notice,
		} as unknown as TerminalSettingsMachinesView;
	};
	return { connections: machineConnections(machines), request, show };
}

// Installing Orchbee on a machine takes the person's consent, on a button that says so, and a button
// that says Connect must never disconnect.
it('connects a machine only by a request that does nothing else', () => {
	const asks: Readonly<Record<Act, boolean>> = {
		connect: true,
		disconnect: false,
		install: false,
		'log-in': true,
		retry: true,
		'retry-now': true,
		update: false,
		'update-this-computer': false,
	};
	for (const act of Object.keys(asks) as Act[]) {
		const { connections, request, show } = savedMachines();
		show({ act, state: 'offline', status: 'Why.' });
		expect(connections.read('devbox')).toEqual({
			connects: asks[act],
			kind: 'away',
			reason: 'Why.',
		});
		connections.connect('devbox');
		expect(request.mock.calls).toEqual(asks[act] ? [[{ act, machine: 'devbox' }]] : []);
	}
});

it('says why connecting a machine failed, and nothing another notice says', () => {
	const { connections, show } = savedMachines();
	const disconnected = { act: 'connect', state: 'disabled', status: 'Not connected.' } as const;
	const reason = (): unknown => connections.read('devbox');
	show(disconnected, { number: 4, text: 'Earlier.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });

	connections.connect('devbox');
	show(disconnected, { number: 4, text: 'Earlier.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });
	show(disconnected, { number: 5, text: 'Not saved.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: 'Not saved.' });
	show(disconnected, { number: 6, text: 'Later.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: 'Not saved.' });

	connections.connect('devbox');
	show({ act: null, state: 'connecting', status: 'Connecting.' }, { number: 6, text: 'Later.' });
	expect(reason()).toEqual({ kind: 'connecting' });
	show(disconnected, { number: 7, text: 'Last.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });
});
