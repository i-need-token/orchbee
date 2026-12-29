import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import { findWorkbenchWorkspace } from '../../project-workspace';
import {
	listWorkspaceMachineMove,
	type WorkspaceMachineMoveMember,
} from '../model/listWorkspaceMachineMove';
import type { WorkbenchNamedTerminal } from '../model/nameWorkbenchTerminals';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority, WorkbenchBusyTerminals } from '../types/workbench-authority';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type {
	WorkbenchMachineMoveLeft,
	WorkbenchMachineMoveRequest,
} from '../types/workbench-machine-move';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { takeAlongToMachine, type GoingTerminals, type GoingToMachine } from './takeAlongToMachine';
import type { WorkbenchWorkspaceMachineInput } from './workbench-action-ids';

/** This computer, as a level's machine. */
const LOCAL = 'local';
/** How long the question waits to learn which terminals are idle before it opens and fills in. */
const TERMINALS_WAIT_MILLISECONDS = 400;
const NONE_BUSY: WorkbenchBusyTerminals = new Map();

/** How a Workspace's change of machine takes along what is open in it. */
export interface WorkbenchMachineMovePorts {
	readonly ask: WorkbenchMachineMoveRequest;
	/** The authority's own change, which says nothing by itself when it is refused. */
	readonly change: WorkbenchAuthority['change'];
	/** Every terminal by the name the person finds it by. */
	readonly nameTerminals: () => readonly WorkbenchNamedTerminal[];
	/** Shows the Workspace updating while `move` runs, then says once what stayed behind. */
	readonly track: (
		input: WorkbenchWorkspaceMachineInput,
		move: () => Promise<WorkbenchMachineMoveLeft>,
	) => Promise<void>;
}

interface ChangeWorkspaceMachineOptions {
	readonly authority: Pick<WorkbenchAuthority, 'busyTerminals' | 'change' | 'webContents'>;
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	readonly machineMove: WorkbenchMachineMovePorts;
	readonly otherMachines?: Pick<WorkbenchOtherMachines, 'getSnapshot'> | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * Places a Workspace on another machine, where its new terminals open and its files are from then on.
 * While a terminal that runs nothing or a web page is open on the machine it leaves, the person is
 * asked first whether these go along, and nothing changes when they cancel; the File Bar then asks
 * about unsaved edits. A Tab follows its Workspace by itself.
 *
 * The Workspace changes before anything goes along, and each terminal and page then on its own, so
 * whatever cannot leaves the Workspace and the rest of it as they are.
 */
export async function changeWorkspaceMachine(
	context: ActionExecutionContext,
	input: WorkbenchWorkspaceMachineInput,
	options: ChangeWorkspaceMachineOptions,
): Promise<ActionResult<void>> {
	const { authority, leaveWorkspaces, machineMove, otherMachines, projectWorkspaceRuntime } =
		options;
	const going = await askWhatGoes(context, input, options);
	if (going === 'cancelled') return { kind: 'cancelled' };
	if (leaveWorkspaces !== undefined && !(await leaveWorkspaces([input.workspaceId]))) {
		return { kind: 'cancelled' };
	}
	const result = await authority.change(context, {
		level: { kind: 'workspace', workspaceId: input.workspaceId },
		machine: input.machine,
		type: 'machine-set',
		whenIdle: false,
	});
	if (going !== null && (result.kind === 'completed' || result.kind === 'unchanged')) {
		await machineMove.track(input, () =>
			takeAlongToMachine(context, going, {
				change: machineMove.change,
				otherMachines,
				projectWorkspaceRuntime,
				webContents: authority.webContents,
			}),
		);
	}
	return result;
}

/**
 * What goes along with the Workspace: null while nothing can, which asks nothing, and once the person
 * leaves it where it is.
 */
async function askWhatGoes(
	context: ActionExecutionContext,
	{ machine, workspaceId }: WorkbenchWorkspaceMachineInput,
	{ authority, machineMove, otherMachines, projectWorkspaceRuntime }: ChangeWorkspaceMachineOptions,
): Promise<GoingToMachine | 'cancelled' | null> {
	const workspace = findWorkbenchWorkspace(projectWorkspaceRuntime.getSnapshot(), workspaceId);
	const placement = otherMachines?.getSnapshot().placement ?? null;
	const from = placement?.levels.workspaces[workspaceId];
	if (workspace === undefined || placement === null || from === undefined || from === machine) {
		return null;
	}
	// A machine that takes no terminal now shows its state in place of what it has free.
	const target = placement.rows.find((row) => row.machine === machine);
	if (target?.end.kind !== 'figures') return null;
	const open = listWorkspaceMachineMove(
		projectWorkspaceRuntime,
		workspace,
		from,
		placement.levels,
		machineMove.nameTerminals(),
	);
	if (open.pages.length + open.terminals.length === 0) return null;
	const terminals = tellTerminals(open.terminals, authority, workspaceId);
	const early = await Promise.race([
		terminals,
		new Promise<null>((resolve) => {
			setTimeout(() => resolve(null), TERMINALS_WAIT_MILLISECONDS);
		}),
	]);
	if (early !== null && early.goes.length + open.pages.length === 0) return null;
	const along = await machineMove.ask(
		{
			machineName: machine === LOCAL ? null : target.name,
			pages: open.pages.map(({ name }) => name),
			terminals: early?.told ?? terminals.then(({ told }) => told),
			workspace: workspace.name,
		},
		context.signal,
	);
	if (along === null) return 'cancelled';
	return along ? { from, machine, pages: open.pages, terminals } : null;
}

/** Which of `terminals` run nothing, so that they go; without an answer each is asked in its turn. */
async function tellTerminals(
	terminals: readonly WorkspaceMachineMoveMember[],
	{ busyTerminals }: Pick<WorkbenchAuthority, 'busyTerminals'>,
	workspaceId: string,
): Promise<GoingTerminals> {
	const busy = terminals.length === 0 ? NONE_BUSY : ((await busyTerminals?.(workspaceId)) ?? null);
	if (busy === null) return { goes: terminals, told: { idle: null, running: [], unknown: [] } };
	const goes = terminals.filter(({ id }) => !busy.has(id));
	const stays = (reason: 'running' | 'unknown'): readonly string[] =>
		terminals.filter(({ id }) => busy.get(id) === reason).map(({ name }) => name);
	return {
		goes,
		told: {
			idle: goes.map(({ name }) => name),
			running: stays('running'),
			unknown: stays('unknown'),
		},
	};
}
