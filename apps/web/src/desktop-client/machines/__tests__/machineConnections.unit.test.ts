import { expect, it, vi } from 'vitest';

import type {
	TerminalSettingsMachineIntent,
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../../terminal-settings-surface';
import type { WorkbenchMachineAct } from '../../../workbench';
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
	const updateThisComputer = vi.fn<() => void>();
	const connections = machineConnections(machines, updateThisComputer);
	return { connections, request, show, updateThisComputer };
}

// Installing Orchbee on a machine takes the person's consent, on a button that says so, and no
// button may disconnect a machine or do anything else than it said when it was pressed.
it('does for a machine only what the pressed button said', () => {
	const said: Readonly<Record<Act, WorkbenchMachineAct | null>> = {
		connect: 'connect',
		disconnect: null,
		install: 'install',
		'log-in': 'connect',
		retry: 'connect',
		'retry-now': 'connect',
		update: 'update',
		'update-this-computer': 'update-this-computer',
	};
	const acts = Object.keys(said) as Act[];
	for (const offered of acts) {
		for (const pressed of new Set(Object.values(said))) {
			if (pressed === null) continue;
			const { connections, request, show, updateThisComputer } = savedMachines();
			show({ act: offered, state: 'offline', status: 'Why.' });
			connections.act('devbox', pressed);
			const asks = said[offered] === pressed;
			const here = offered === 'update-this-computer';
			expect(request.mock.calls).toEqual(
				asks && !here ? [[{ act: offered, machine: 'devbox' }]] : [],
			);
			expect(updateThisComputer).toHaveBeenCalledTimes(asks && here ? 1 : 0);
		}
		const { connections, show } = savedMachines();
		show({ act: offered, state: 'offline', status: 'Why.' });
		const read = connections.read('devbox');
		expect(read?.kind === 'away' ? (read.action?.act ?? null) : undefined).toBe(said[offered]);
	}
});

it('says why connecting a machine failed, and nothing another notice says', () => {
	const { connections, show } = savedMachines();
	const disconnected = { act: 'connect', state: 'disabled', status: 'Not connected.' } as const;
	const reason = (): unknown => connections.read('devbox');
	show(disconnected, { number: 4, text: 'Earlier.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });

	connections.act('devbox', 'connect');
	show(disconnected, { number: 4, text: 'Earlier.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });
	show(disconnected, { number: 5, text: 'Not saved.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: 'Not saved.' });
	show(disconnected, { number: 6, text: 'Later.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: 'Not saved.' });

	connections.act('devbox', 'connect');
	show({ act: null, state: 'connecting', status: 'Connecting.' }, { number: 6, text: 'Later.' });
	expect(reason()).toEqual({ kind: 'connecting' });
	show(disconnected, { number: 7, text: 'Last.' });
	expect(reason()).toMatchObject({ kind: 'away', reason: null });
});
