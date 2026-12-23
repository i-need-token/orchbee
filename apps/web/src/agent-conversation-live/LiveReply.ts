import type {
	AgentConversation,
	ConversationAssistantMessage,
	ConversationItem,
} from '../agent-conversation-model';
import { antigravityAnswerText } from '../agent-transcripts';
import type { LiveInterfaceWrittenAnswer } from './live-interface-contract';

function recorded({ step }: LiveInterfaceWrittenAnswer, { lastStep }: AgentConversation): boolean {
	return lastStep !== null && lastStep >= step;
}

/**
 * A turn's `items` without what a try at the request had written when its connection broke, which
 * they end with but for its error: the Agent writes it anew.
 */
function beforeNextTry(items: readonly ConversationItem[]): readonly ConversationItem[] {
	let last = items.length - 1;
	let failed = false;
	while (items[last]?.kind === 'error' || items[last]?.kind === 'thinking') {
		failed ||= items[last]?.kind === 'error';
		last -= 1;
	}
	if (!failed || items[last]?.kind !== 'assistant-message') return items;
	return items.filter((_, index) => index !== last);
}

/**
 * The answer the Agent writes, which its record holds only once it is whole, or broke off. It stands
 * at the end of the turn under way and grows there as the Session reads more of it, until the
 * record's own takes its place under the same id, which may come after the turn is over.
 */
export class LiveReply {
	/** The message it shows as, which stays the same while nothing of it changes. */
	#message: ConversationAssistantMessage | null = null;
	/** What was read last of it, as long as the record does not have its step. */
	#reply: LiveInterfaceWrittenAnswer | null = null;
	/** The turn it is written in, once it shows. */
	#turn: string | null = null;

	/** The Agent's own files hold `reply` now, null for none, and its record holds `conversation`. */
	read(reply: LiveInterfaceWrittenAnswer | null, conversation: AgentConversation): void {
		if (reply === null || recorded(reply, conversation)) return;
		if (reply.step !== this.#reply?.step) this.#turn = null;
		this.#reply = reply;
	}

	/** The record holds `conversation` now, the answer perhaps with it. */
	recorded(conversation: AgentConversation): void {
		if (this.#reply === null || !recorded(this.#reply, conversation)) return;
		this.#message = null;
		this.#reply = null;
		this.#turn = null;
	}

	/** `conversation` with the answer at the end of its last turn, which `goesOn` or is over. */
	placed(conversation: AgentConversation, goesOn: boolean): AgentConversation {
		const { entries, nextMessage: id } = conversation;
		const turn = entries.at(-1);
		if (this.#reply === null || id === null || turn?.kind !== 'turn') return conversation;
		if (goesOn) this.#turn = turn.id;
		else if (this.#turn !== turn.id) return conversation;
		const text = antigravityAnswerText(this.#reply.text);
		if (text === '') return conversation;
		const items = [...beforeNextTry(turn.items), this.#shown(id, text, goesOn)];
		return { ...conversation, entries: [...entries.slice(0, -1), { ...turn, items }] };
	}

	#shown(id: string, text: string, writing: boolean): ConversationAssistantMessage {
		const last = this.#message;
		if (
			last?.id === id &&
			last.writing === writing &&
			last.text.kind === 'inline' &&
			last.text.text === text
		) {
			return last;
		}
		this.#message = {
			id,
			kind: 'assistant-message',
			role: null,
			text: { kind: 'inline', text },
			time: null,
			writing,
		};
		return this.#message;
	}
}
