import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { WorkspaceMachineMoveMember } from '../model/listWorkspaceMachineMove';
import {
	findWorkbenchAgentDestination,
	type WorkbenchAgentDestination,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type {
	WorkbenchMachineMoveLeft,
	WorkbenchMachineMoveTerminals,
} from '../types/workbench-machine-move';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { findWorkbenchWebPage } from '../web-pages/findWorkbenchWebPage';
import { movePageConfirmingLeave } from '../web-pages/movePageConfirmingLeave';

/** How many terminals start again at the same time, as many as the Server takes from one window. */
const TERMINALS_AT_ONCE = 3;

/** The terminals that go along, with what the person was told of all of them. */
export interface GoingTerminals {
	readonly goes: readonly WorkspaceMachineMoveMember[];
	readonly told: WorkbenchMachineMoveTerminals;
}

/** What goes along with a Workspace that went from the machine `from` to `machine`. */
export interface GoingToMachine {
	readonly from: string;
	readonly machine: string;
	readonly pages: readonly WorkspaceMachineMoveMember[];
	/** Settles once the Session has told which terminals are idle, or gave no answer. */
	readonly terminals: Promise<GoingTerminals>;
}

interface TakeAlongToMachineOptions {
	readonly change: WorkbenchAuthority['change'];
	readonly otherMachines: Pick<WorkbenchOtherMachines, 'getSnapshot'> | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly webContents: WorkbenchAuthority['webContents'];
}

/**
 * Starts terminals again and loads web pages again on the machine their Workspace went to, and
 * answers what stayed although the person was told that it goes. A few terminals start at the same
 * time, each only while it still runs nothing; one that started a program meanwhile stays. The pages
 * go one after the other, since each may ask the person before it is left. Once the machine takes no
 * terminal any more, the terminals after that are not tried. One that closed or went elsewhere
 * meanwhile is left alone.
 */
export async function takeAlongToMachine(
	context: ActionExecutionContext,
	{ from, machine, pages, terminals }: GoingToMachine,
	{ change, otherMachines, projectWorkspaceRuntime, webContents }: TakeAlongToMachineOptions,
): Promise<WorkbenchMachineMoveLeft> {
	const failed: WorkspaceMachineMoveMember[] = [];
	const running: WorkspaceMachineMoveMember[] = [];
	let reason: WorkbenchMachineMoveLeft['reason'] = 'other';
	const fail = (member: WorkspaceMachineMoveMember, result: ActionResult<void>): void => {
		if (reason === 'other') reason = refusalReason(result);
		failed.push(member);
	};
	const terminalThere = (presentationId: string): WorkbenchAgentDestination | null =>
		otherMachines?.getSnapshot().placement?.levels.terminals[presentationId] === from
			? findWorkbenchAgentDestination(projectWorkspaceRuntime, presentationId)
			: null;
	const pageThere = (contentId: string): boolean =>
		findWorkbenchWebPage(projectWorkspaceRuntime, contentId)?.content.machine === from;
	const { goes, told } = await terminals;

	const moveTerminal = async (terminal: WorkspaceMachineMoveMember): Promise<void> => {
		const place = terminalThere(terminal.id);
		if (place === null) return;
		if (reason !== 'other') {
			failed.push(terminal);
			return;
		}
		const { panelId, presentationId, tabId, terminalContextId } = place;
		const result = await change(context, {
			level: { kind: 'terminal', panelId, presentationId, tabId, terminalContextId },
			machine,
			type: 'machine-set',
			whenIdle: true,
		});
		if (result.kind === 'blocked' && result.code === 'confirmation-required') {
			// While nobody told which are idle, the person read that one which runs something stays.
			if (told.idle !== null) running.push(terminal);
		} else if (!applied(result)) {
			fail(terminal, result);
		}
	};
	const movePage = async (page: WorkspaceMachineMoveMember): Promise<void> => {
		if (webContents === undefined || !pageThere(page.id)) return;
		const contentId = page.id;
		const result = await movePageConfirmingLeave(
			projectWorkspaceRuntime,
			webContents,
			contentId,
			context.signal,
			(leaveConfirmed) => webContents.setMachine(context, { contentId, leaveConfirmed, machine }),
		);
		// The person kept it when it asked them, so they know that it stays.
		const kept = result.kind === 'blocked' && result.code === 'page-kept';
		if (!kept && !applied(result)) fail(page, result);
	};
	await Promise.all([runEach(goes, TERMINALS_AT_ONCE, moveTerminal), runEach(pages, 1, movePage)]);

	const namesOfThere = (members: readonly WorkspaceMachineMoveMember[]): readonly string[] =>
		members.filter(({ id }) => terminalThere(id) !== null || pageThere(id)).map(({ name }) => name);
	return { failed: namesOfThere(failed), reason, running: namesOfThere(running) };
}

function applied(result: ActionResult<void>): boolean {
	return result.kind === 'completed' || result.kind === 'unchanged';
}

/** Why the machine refused, where it would refuse every other terminal for the same reason. */
function refusalReason(result: ActionResult<void>): WorkbenchMachineMoveLeft['reason'] {
	if (result.kind !== 'failed') return 'other';
	switch (result.failure.code) {
		case 'machine-disconnected':
		case 'no-compatible-worker':
			return 'disconnected';
		case 'terminal-limit-reached':
			return 'limit';
		default:
			return 'other';
	}
}

/** Runs `run` on each of `items` in their order, at most `atOnce` of them at the same time. */
async function runEach<Item>(
	items: readonly Item[],
	atOnce: number,
	run: (item: Item) => Promise<void>,
): Promise<void> {
	const waiting = items.values();
	const lane = async (): Promise<void> => {
		for (const item of waiting) await run(item);
	};
	await Promise.all(Array.from({ length: atOnce }, lane));
}
