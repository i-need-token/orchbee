import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
	WorkbenchOtherMachinesSnapshot,
	WorkbenchWorkspaceMachineMark,
} from '../../../types/workbench-other-machines';
import type { WorkbenchProcessesMachine } from '../../../types/workbench-processes';

/** This computer, as reports and levels name it. */
export const LOCAL_MACHINE = 'local';

/** How the page writes the machines of a report. */
export interface PageMachines {
	/** Whether a machine cannot be reached, so that what is listed of it is from before. */
	readonly away: (machine: string) => boolean;
	/** A machine's mark where it is not this computer; null for this one. */
	readonly mark: (machine: string) => WorkbenchMachineMark | null;
	/** The mark of a machine on a row under a Workspace that runs elsewhere; null on its own. */
	readonly markBeside: (machine: string, workspaceId: string) => WorkbenchMachineMark | null;
	readonly markOfWorkspace: (workspaceId: string) => WorkbenchWorkspaceMachineMark | null;
	/** What the window calls a machine; one no longer saved goes by the start of its identity. */
	readonly nameOf: (machine: string) => string;
}

/** The first characters a machine no longer saved goes by. */
const SHORT_IDENTITY = 8;

export function pageMachines(
	reported: readonly WorkbenchProcessesMachine[],
	known: WorkbenchOtherMachinesSnapshot | null,
): PageMachines {
	const away = new Set<string>(
		reported.filter(({ state }) => state.kind === 'unreachable').map(({ machine }) => machine),
	);
	const marks: WorkbenchMachineMarks | null = known?.marks ?? null;
	const nameOf = (machine: string): string =>
		marks?.machines[machine]?.name ?? machine.slice(0, SHORT_IDENTITY);
	const markOf = (machine: string): WorkbenchMachineMark =>
		marks?.machines[machine] ?? { color: null, name: nameOf(machine) };
	return {
		away: (machine) => away.has(machine),
		mark: (machine) => (machine === LOCAL_MACHINE ? null : markOf(machine)),
		markBeside: (machine, workspaceId) =>
			machine === (known?.placement?.levels.workspaces[workspaceId] ?? LOCAL_MACHINE)
				? null
				: markOf(machine),
		markOfWorkspace: (workspaceId) => marks?.workspaces[workspaceId] ?? null,
		nameOf,
	};
}
