import type {
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../terminal-settings-surface';
import type {
	WorkbenchMachineAct,
	WorkbenchMachineConnection,
	WorkbenchMachineConnections,
} from '../../workbench';

type Machine = TerminalSettingsMachinesView['machines'][number];
type MachineAct = NonNullable<Machine['action']>['act'];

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
 * What each button of a machine in Settings › Machines does toward its connection: none for the one
 * that stops Orchbee from connecting to it.
 */
const ACTS: Readonly<Record<MachineAct, WorkbenchMachineAct | null>> = {
	connect: 'connect',
	disconnect: null,
	install: 'install',
	'log-in': 'connect',
	retry: 'connect',
	'retry-now': 'connect',
	update: 'update',
	'update-this-computer': 'update-this-computer',
};

/**
 * The saved machines' connections for what waits for one outside Settings, as a page of a machine
 * that is not connected: what the machine's page in Settings › Machines says of it, and its button
 * there. `updateThisComputer` opens About to check for this computer's update, as that button does.
 */
export function machineConnections(
	machines: TerminalSettingsMachines,
	updateThisComputer: () => void,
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
			action: actionOf(machine),
			kind: 'away',
			reason: machine.state === 'disabled' ? failure : machine.status,
		};
	};
	return {
		act: (id, act) => {
			const current = machines.getSnapshot();
			const offered = current?.machines.find((saved) => saved.machine === id)?.action?.act;
			if (offered === undefined || ACTS[offered] !== act) return;
			if (offered === 'update-this-computer') {
				updateThisComputer();
				return;
			}
			asked = { failure: null, machine: id, notice: current?.notice?.number };
			machines.request({ act: offered, machine: id });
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

/** What a machine's button in Settings › Machines does toward its connection, in its words. */
function actionOf(
	machine: Machine,
): Extract<WorkbenchMachineConnection, { readonly kind: 'away' }>['action'] {
	const { action } = machine;
	const act = action === null ? null : ACTS[action.act];
	if (action === null || act === null) return null;
	return act === 'connect' ? { act } : { act, label: action.label };
}
