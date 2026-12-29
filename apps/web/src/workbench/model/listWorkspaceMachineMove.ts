import { listWorkspaceAreaContexts, type WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	panelContentTitle,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-layout-types';
import type { WorkbenchMachineLevels } from '../types/workbench-other-machines';
import { listWorkspaceWebPages } from '../web-pages/listWorkspaceWebPages';
import { webPageFilePath } from '../web-pages/webPageFilePath';
import type { WorkbenchNamedTerminal } from './nameWorkbenchTerminals';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** A terminal, by its Presentation, or a web page, by its content, under the name it shows. */
export interface WorkspaceMachineMoveMember {
	readonly id: string;
	readonly name: string;
}

/** What is open in a Workspace on the machine the Workspace itself runs on. */
interface WorkspaceMachineMove {
	readonly pages: readonly WorkspaceMachineMoveMember[];
	/** In the sidebar's order; some may run something. */
	readonly terminals: readonly WorkspaceMachineMoveMember[];
}

/** An Agent waits in it, in a new conversation's draft or after a restart, and starts only there. */
function holdsAgentStart({ agentDraft, lifecycle }: TerminalPresentation): boolean {
	return (
		agentDraft !== undefined || (lifecycle.kind === 'unbound' && lifecycle.agentWaits === true)
	);
}

/**
 * The terminals and web pages of a Workspace, in every Area of it, that run on `machine`. What the
 * person put on another machine is not among them, nor is a terminal in which an Agent waits to
 * start: another machine starts none. A page that shows a file of this computer stays too, as another
 * machine has none by its name.
 */
export function listWorkspaceMachineMove(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getTerminalContext'>,
	workspace: WorkbenchWorkspace,
	machine: string,
	levels: WorkbenchMachineLevels,
	terminals: readonly WorkbenchNamedTerminal[],
): WorkspaceMachineMove {
	const there = new Set(
		listWorkspaceAreaContexts(workspace)
			.flatMap(
				(terminalContextId) =>
					runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ??
					[],
			)
			.flatMap(({ root }) => collectPanelLeaves(root).flatMap(panelTerminalPresentations))
			.filter(
				(terminal) =>
					levels.terminals[terminal.presentationId] === machine && !holdsAgentStart(terminal),
			)
			.map(({ presentationId }) => presentationId),
	);
	return {
		pages: listWorkspaceWebPages(runtime, workspace)
			.filter(
				({ content: { machine: runsOn, url } }) =>
					runsOn === machine && (url === null || webPageFilePath(url) === null),
			)
			.map(({ content }) => ({ id: content.contentId, name: panelContentTitle(content) })),
		terminals: terminals
			.filter(({ destination }) => there.has(destination.presentationId))
			.map(({ destination, name }) => ({ id: destination.presentationId, name })),
	};
}
