import type { ConversationSubagentState } from '../../../../agent-conversation-model';
import type { AgentStateLook } from '../../../../agent-state-glyph';

/** The hexagon of each state a subagent can be in, as the Agent rows of the Sidebar show theirs. */
export const SUBAGENT_LOOKS: Readonly<Record<ConversationSubagentState, AgentStateLook>> = {
	failed: { shape: 'hex', tone: 'danger' },
	finished: { shape: 'hex', tone: 'success' },
	// It reported what it was started for.
	idle: { shape: 'hex', tone: 'success' },
	running: { shape: 'hex', tone: 'working' },
	starting: { shape: 'hex', tone: 'working' },
	stopped: { shape: 'ring', tone: 'idle' },
	unknown: { shape: 'dot', tone: 'neutral' },
	waiting: { shape: 'hex', tone: 'attention' },
};

/** The states from the one that asks most of the person to the one that asks nothing. */
const RANKED: readonly ConversationSubagentState[] = [
	'waiting',
	'failed',
	'running',
	'starting',
	'unknown',
	'idle',
	'stopped',
	'finished',
];

/** The hexagon that stands for subagents in several states: that of the one that asks most. */
export function loudestLook(states: readonly ConversationSubagentState[]): AgentStateLook {
	return SUBAGENT_LOOKS[RANKED.find((state) => states.includes(state)) ?? 'unknown'];
}
