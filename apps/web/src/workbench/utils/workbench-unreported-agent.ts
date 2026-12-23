import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchAgentStarts } from '../model/WorkbenchAgentStarts';

/** Whether the terminal behind a Presentation ended or never ran, and none comes by itself. */
export function terminalPresentationEnded(lifecycle: TerminalPresentation['lifecycle']): boolean {
	switch (lifecycle.kind) {
		case 'exited':
		case 'failed':
		case 'launch-failed':
			return true;
		case 'running':
			return false;
		case 'unbound':
			return lifecycle.held;
	}
}

/**
 * The Agent a main Presentation is for while the Session reports none there: the one its draft
 * starts, the one that started from that draft, or the one that exited while its conversation goes on
 * showing, the last two until its terminal ends; null for any other.
 */
export function workbenchUnreportedAgent(
	{ agentDraft, lifecycle, presentationId }: TerminalPresentation,
	starts: Pick<WorkbenchAgentStarts, 'agentOf'> | undefined,
	views: Pick<WorkbenchAgentPanelViews, 'leftOf' | 'peek'> | undefined,
): string | null {
	if (agentDraft !== undefined) return agentDraft.providerId;
	if (terminalPresentationEnded(lifecycle)) return null;
	const left =
		views?.peek(presentationId) === 'conversation' ? views.leftOf(presentationId) : undefined;
	return (starts?.agentOf(presentationId) ?? left)?.provider ?? null;
}
