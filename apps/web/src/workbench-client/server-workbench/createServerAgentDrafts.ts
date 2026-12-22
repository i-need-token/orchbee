import type {
	WorkbenchAgentDrafts,
	WorkbenchAgentDraftStart,
	WorkbenchAgentDraftUpdate,
} from '../../workbench';
import {
	panelPresentations,
	type WorkbenchPanelNode,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import type { ServerWorkbenchSession, ServerWorkbenchSubmission } from './ServerWorkbenchSession';
import { DEFAULT_TERMINAL_GEOMETRY } from './workspace-launch';

type DraftSession = Pick<ServerWorkbenchSession, 'submit'>;

/** The Area, Tab and Panel whose main Presentation holds a draft. */
interface DraftPlace {
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

const GONE = { kind: 'gone' } as const;
/**
 * The size of a terminal whose Agent's conversation shows in its place, until a person shows the
 * terminal: large enough that the Agent draws the rows of its pages and lists whole, which the
 * conversation reads them from.
 */
const UNSHOWN_TERMINAL_GEOMETRY = { ...DEFAULT_TERMINAL_GEOMETRY, columns: 160, rows: 50 };

/**
 * The Session's drafts of Agent starts, each named by the Presentation that holds it. A change sends
 * the whole draft and the Session keeps the last one; a start sends the draft as the person saw it,
 * which the Session makes the draft before it starts the terminal. Nothing is repeated: a person acts
 * again.
 */
export function createServerAgentDrafts(session: DraftSession): WorkbenchAgentDrafts {
	return {
		update: async (presentationId, draft) => {
			let held = false;
			const submission = await session.submit((snapshot) => {
				const place = findDraft(snapshot, presentationId);
				held = place !== null;
				return place === null
					? null
					: readServerWorkbenchAction({
							...place,
							draft,
							kind: 'panel.update-agent-draft',
							presentationId,
						});
			});
			return held ? draftUpdated(submission) : GONE;
		},
		start: async (presentationId, draft, message) => {
			let held = false;
			const submission = await session.submit((snapshot) => {
				const place = findDraft(snapshot, presentationId);
				held = place !== null;
				return place === null
					? null
					: readServerWorkbenchAction({
							...place,
							agentMessage: message,
							draft,
							geometry: UNSHOWN_TERMINAL_GEOMETRY,
							kind: 'panel.start-agent-draft',
							presentationId,
						});
			});
			return held ? draftStarted(submission) : GONE;
		},
	};
}

function draftUpdated(submission: ServerWorkbenchSubmission): WorkbenchAgentDraftUpdate {
	if (submission.kind !== 'settled') return { kind: 'not-updated' };
	const { outcome } = submission;
	if (outcome.kind === 'agent-draft-updated') return { kind: 'updated' };
	return outcome.kind === 'rejected' && outcome.reason === 'panel-unavailable'
		? GONE
		: { kind: 'not-updated' };
}

/**
 * How a start went, as far as the command tells: once its terminal runs, the Agent's interface
 * stream tells how the first message goes. A terminal that never started leaves the draft as it was.
 */
function draftStarted(submission: ServerWorkbenchSubmission): WorkbenchAgentDraftStart {
	if (submission.kind === 'not-submitted') return { kind: 'not-started', reason: 'not-sent' };
	if (submission.kind === 'outcome-unknown') return { kind: 'not-started', reason: 'unknown' };
	const { outcome } = submission;
	switch (outcome.kind) {
		case 'panel-terminal-pending':
			return { kind: 'started' };
		case 'panel-terminal-created':
			switch (outcome.terminalOutcome.kind) {
				case 'started':
					return { kind: 'started' };
				case 'unavailable':
					return {
						kind: 'not-started',
						reason: outcome.terminalOutcome.reason === 'server-busy' ? 'busy' : 'unavailable',
					};
				case 'failed':
					return { kind: 'not-started', reason: 'failed' };
				case 'held':
				case 'outcome-unknown':
					return { kind: 'not-started', reason: 'unknown' };
			}
			break;
		case 'rejected':
			if (outcome.reason === 'panel-unavailable') return GONE;
			break;
		default:
			break;
	}
	return { kind: 'not-started', reason: 'failed' };
}

/** The place of the draft `presentationId` names, as this snapshot shows it; null where none holds it. */
function findDraft(snapshot: WorkbenchSnapshot, presentationId: string): DraftPlace | null {
	for (const context of snapshot.terminalContexts) {
		for (const tab of context.tabs) {
			const panelId = findDraftPanel(tab.root, presentationId);
			if (panelId !== null) {
				return { panelId, tabId: tab.tabId, terminalContextId: context.terminalContextId };
			}
		}
	}
	return null;
}

function findDraftPanel(node: WorkbenchPanelNode, presentationId: string): string | null {
	if (node.kind === 'panel') {
		const [primary] = panelPresentations(node);
		return primary?.presentationId === presentationId && primary.agentDraft !== undefined
			? node.panelId
			: null;
	}
	for (const slot of node.children) {
		const found = findDraftPanel(slot.node, presentationId);
		if (found !== null) return found;
	}
	return null;
}
