import type {
	AgentConversation,
	ConversationSubagent,
	ConversationSubagentState,
	PendingRequest,
} from '../agent-conversation-model';

/** A subagent that may ask for something. */
export interface AskingSubagent {
	/** The step that started it. */
	readonly stepId: string;
	readonly subagent: ConversationSubagent;
}

/** The states in which a subagent may ask for something: each but those it has ended in. */
const MAY_ASK: ReadonlySet<ConversationSubagentState> = new Set([
	'running',
	'starting',
	'unknown',
	'waiting',
]);
/** The type of a subagent like the Agent itself, which a request without a name comes from. */
const LIKE_THE_AGENT = 'self';

/** The subagents of a conversation that may ask for something. */
export function askers(conversation: AgentConversation): readonly AskingSubagent[] {
	return conversation.entries.flatMap((entry) =>
		entry.kind === 'turn'
			? entry.items.flatMap((item) =>
					item.kind === 'tool' && item.subagent !== null && MAY_ASK.has(item.subagent.state)
						? [{ stepId: item.id, subagent: item.subagent }]
						: [],
				)
			: [],
	);
}

/**
 * The requests with the step that started each subagent that asks, whose card then says what it waits
 * for. The Agent's screen tells the one that asks by its name, or its type where it has none, so a
 * request is tied to a step only where one subagent alone can be it.
 */
export function withAskers(
	requests: readonly PendingRequest[],
	conversation: AgentConversation,
): readonly PendingRequest[] {
	return requests.map((request) => {
		const { origin } = request;
		if (origin.kind !== 'subagent' || origin.stepId !== null) return request;
		const called = origin.name ?? LIKE_THE_AGENT;
		const able = askers(conversation).filter(
			({ subagent: { agentType, name } }) => called === agentType || called === name,
		);
		const only = able.length === 1 ? able[0] : undefined;
		return only === undefined
			? request
			: { ...request, origin: { ...origin, stepId: only.stepId } };
	});
}
