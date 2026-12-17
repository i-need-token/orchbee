import type {
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../terminal-settings-surface';
import type { WorkbenchMachineConnection, WorkbenchMachineConnections } from '../../workbench';

type Machine = TerminalSettingsMachinesView['machines'][number];

/** A disconnected machine asked for here, until it leaves that state. */
interface AskedMachine {
	/** What kept it from being connected, once a later notice says so. */
	readonly failure: string | null;
	readonly machine: string;
	/** The number of the notice up when it was asked for. */
	readonly notice: number | undefined;
}

const CONNECTED: WorkbenchMachineConnection = { kind: 'connected' };
const CONNECTING: WorkbenchMachineConnection = { kind: 'connecting' };
const DELETED: WorkbenchMachineConnection = { kind: 'deleted' };

/**
 * The saved machines' connections for what waits for one outside Settings, as a page of a machine
 * that is not connected: what the machine's page in Settings › Machines says of it, and its button
 * there where that connects it.
 */
export function machineConnections(
	machines: TerminalSettingsMachines,
): WorkbenchMachineConnections {
	let view: TerminalSettingsMachinesView | null = null;
	let connections: ReadonlyMap<string, WorkbenchMachineConnection> = new Map();
	let asked: AskedMachine | null = null;

	const connectionOf = (machine: Machine): WorkbenchMachineConnection => {
		if (machine.state === 'online') return CONNECTED;
		if (machine.state === 'connecting') return CONNECTING;
		// One disconnected in Settings has no more to say than that, unless connecting it failed.
		const failure = asked?.machine === machine.machine ? asked.failure : null;
		return {
			connects: connectingAct(machine) !== null,
			kind: 'away',
			reason: machine.state === 'disabled' ? failure : machine.status,
		};
	};
	return {
		connect: (id) => {
			const current = machines.getSnapshot();
			const machine = current?.machines.find((saved) => saved.machine === id);
			const act = machine === undefined ? null : connectingAct(machine);
			if (act === null) return;
			asked = { failure: null, machine: id, notice: current?.notice?.number };
			machines.request({ act, machine: id });
		},
		read: (id) => {
			const current = machines.getSnapshot();
			if (current !== view) {
				view = current;
				asked = followAsked(asked, current);
				connections = new Map(
					current?.machines.map((machine) => [machine.machine, connectionOf(machine)]),
				);
			}
			return connections.get(id) ?? (current?.catalog === 'read' ? DELETED : null);
		},
		subscribe: machines.subscribe,
	};
}

/** What is left to know of `asked` by `view`: nothing once its machine is no longer disconnected. */
function followAsked(
	asked: AskedMachine | null,
	view: TerminalSettingsMachinesView | null,
): AskedMachine | null {
	if (asked === null || view === null) return null;
	const machine = view.machines.find((saved) => saved.machine === asked.machine);
	if (machine?.state !== 'disabled') return null;
	return asked.failure === null && view.notice !== null && view.notice.number !== asked.notice
		? { ...asked, failure: view.notice.text }
		: asked;
}

/**
 * What a machine's button in Settings › Machines asks for where that only connects it. Null where it
 * does anything else: it may disconnect the machine, or put this computer's Orchbee there, which the
 * person agrees to only on a button that says so.
 */
function connectingAct(machine: Machine): 'connect' | 'log-in' | 'retry' | 'retry-now' | null {
	const act = machine.action?.act;
	return act === 'connect' || act === 'log-in' || act === 'retry' || act === 'retry-now'
		? act
		: null;
}
