import type {
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../terminal-settings-surface';
import type { ServerMachineRelease, ServerMachineTerminals } from '../../workbench-client';

/** The window's Session, which runs remote nodes and can release a machine. */
interface MachineReleasingSession {
	/** Asks the Session to release `machine` before its removal; it never rejects. */
	readonly release: (machine: string) => Promise<ServerMachineRelease>;
	/** The Session's terminals on `machine` now. */
	readonly terminals: (machine: string) => ServerMachineTerminals;
	/** Calls `listener` whenever the Session's terminals may have changed. */
	readonly subscribe: (listener: () => void) => () => void;
}

/** The view the saved machines reported, and what it was decorated with. */
interface Decorated {
	readonly from: TerminalSettingsMachinesView;
	readonly removing: string | null;
	readonly counts: readonly ServerMachineTerminals[];
	readonly view: TerminalSettingsMachinesView;
}

/**
 * The saved machines, where the window's Session runs remote nodes: each says how many of the
 * Session's terminals run there, which removing it stops, and a removal waits for the Session's
 * release of the machine, which ends them while its node serves them. The removal then carries how
 * the release ended; a release that failed keeps the machine, which the machines process reports.
 */
export function machinesReleasingSession(
	machines: TerminalSettingsMachines,
	session: MachineReleasingSession,
): TerminalSettingsMachines {
	const listeners = new Set<() => void>();
	let removing: string | null = null;
	let decorated: Decorated | null = null;
	const notify = (): void => {
		for (const listener of listeners) listener();
	};
	return {
		getSnapshot: () => {
			const view = machines.getSnapshot();
			if (view === null) return null;
			const counts = view.machines.map((machine) => session.terminals(machine.machine));
			if (
				decorated?.from === view &&
				decorated.removing === removing &&
				sameCounts(decorated.counts, counts)
			) {
				return decorated.view;
			}
			decorated = {
				counts,
				from: view,
				removing,
				view: {
					...view,
					machines: view.machines.map((machine, index) => ({
						...machine,
						removal: counts[index],
						removing: machine.machine === removing,
					})),
				},
			};
			return decorated.view;
		},
		request: (intent) => {
			if (intent.act !== 'remove' || intent.release !== undefined) {
				machines.request(intent);
				return;
			}
			// One removal at a time: the page offers Remove only while none runs.
			if (removing !== null) return;
			removing = intent.machine;
			notify();
			void session.release(intent.machine).then((release) => {
				removing = null;
				notify();
				machines.request(release === 'unserved' ? intent : { ...intent, release });
			});
		},
		showCapacity: () => machines.showCapacity(),
		subscribe: (listener) => {
			listeners.add(listener);
			const stopMachines = machines.subscribe(listener);
			const stopSession = session.subscribe(listener);
			return () => {
				listeners.delete(listener);
				stopMachines();
				stopSession();
			};
		},
	};
}

function sameCounts(
	left: readonly ServerMachineTerminals[],
	right: readonly ServerMachineTerminals[],
): boolean {
	return (
		left.length === right.length &&
		left.every(
			(count, index) =>
				count.terminals === right[index]?.terminals && count.reachable === right[index]?.reachable,
		)
	);
}
