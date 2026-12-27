import type {
	AgentConversation,
	ConversationActivity,
	ConversationAssistantMessage,
	ConversationEntry,
	ConversationItem,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';
import {
	recordedSnapshot,
	type ConversationActionResult,
	type ConversationSnapshot,
} from '../agent-conversation-view';

/** The folder the scenarios' made-up Agent works in. */
const SCENARIO_WORKSPACE = '/home/dev/projects/storefront';

/** What an action gives back once the Agent took it. */
export const DONE: ConversationActionResult = { kind: 'done' };

/** A made-up conversation of Claude Code's, of `entries`. */
export function scenarioConversation(
	id: string,
	entries: readonly ConversationEntry[],
): AgentConversation {
	return {
		background: [],
		context: null,
		entries,
		id,
		lastStep: null,
		nextMessage: null,
		parent: null,
		pullRequest: null,
		source: 'claude-code',
		title: null,
		truncatedStart: false,
		workspace: SCENARIO_WORKSPACE,
	};
}

/** A message the person typed and sent, which the Agent took. */
export function scenarioUserMessage(
	id: string,
	time: number,
	text: string,
): ConversationUserMessage {
	return {
		files: [],
		id,
		images: [],
		kind: 'user-message',
		output: null,
		outputBefore: 0,
		parts: [],
		planned: false,
		running: false,
		sending: null,
		text: { kind: 'inline', text },
		time,
		via: 'typed',
	};
}

/** The Agent's answer, Markdown; one it is still writing where `writing`. */
export function scenarioAnswer(
	id: string,
	time: number,
	text: string,
	writing = false,
): ConversationAssistantMessage {
	return {
		id,
		kind: 'assistant-message',
		role: 'answer',
		text: { kind: 'inline', text },
		time,
		writing,
	};
}

/** A turn the person started with `prompt` at `startedAt`, still under way where `durationMs` is null. */
export function scenarioTurn(
	id: string,
	startedAt: number,
	prompt: string,
	items: readonly ConversationItem[],
	durationMs: number | null,
): ConversationTurn {
	return {
		continued: false,
		durationMs,
		ending: durationMs === null ? null : 'completed',
		id,
		items,
		kind: 'turn',
		prompt: scenarioUserMessage(`${id}:prompt`, startedAt, prompt),
		startedAt,
		unrecognized: [],
	};
}

/** What the Agent does: `state`, in the turn started at `turnStartedAt`, or between turns for null. */
export function scenarioActivity(
	state: ConversationActivity['state'],
	turnStartedAt: number | null,
): ConversationActivity {
	return { compactingSince: null, label: null, retry: null, state, stopping: false, turnStartedAt };
}

/** `conversation` as the Agent's `activity` leaves it, with what `state` sets beside it. */
export function scenarioSnapshot(
	conversation: AgentConversation,
	activity: ConversationActivity,
	state: Partial<Omit<ConversationSnapshot, 'activity' | 'conversation'>>,
): ConversationSnapshot {
	return { ...recordedSnapshot(conversation, activity, null), ...state };
}
