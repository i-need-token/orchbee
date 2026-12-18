import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAgentStarts } from '../model/WorkbenchAgentStarts';

/** Whether the terminal behind a Presentation ended, or never ran. */
export function terminalPresentationEnded({ kind }: TerminalPresentation['lifecycle']): boolean {
	return kind === 'exited' || kind === 'failed' || kind === 'launch-failed';
}

/**
 * The Agent a main Presentation is for while the Session reports none there: the one its draft
 * starts, or the one that started from that draft, until its terminal ends; null for any other.
 */
export function workbenchStartingAgent(
	presentation: TerminalPresentation,
	starts: Pick<WorkbenchAgentStarts, 'agentOf'> | undefined,
): string | null {
	if (presentation.agentDraft !== undefined) return presentation.agentDraft.providerId;
	if (terminalPresentationEnded(presentation.lifecycle)) return null;
	return starts?.agentOf(presentation.presentationId)?.provider ?? null;
}
