import type { AgentConversation, AgentPage, AgentPageStep } from '../agent-conversation-model';
import {
	listedPoint,
	listsMessages,
	rewindTo,
	rewound,
	type ConversationRewind,
	type RewindPoint,
} from '../agent-conversation-policy';

/**
 * Where the person goes back to in a conversation from the Agent's list of their messages. The Agent
 * goes on from there at once, while its record says so only with what comes next, so until then the
 * conversation leaves out itself what they went back past.
 */
export class LiveRewinds {
	readonly #note: (rewind: ConversationRewind) => void;
	#recorded: AgentConversation;
	#rewinds: readonly ConversationRewind[];

	/** `rewinds` are those the window knows of already; `note` learns of each new one. */
	constructor(
		recorded: AgentConversation,
		rewinds: readonly ConversationRewind[],
		note: (rewind: ConversationRewind) => void,
	) {
		this.#note = note;
		this.#recorded = recorded;
		this.#rewinds = rewinds;
	}

	/** The conversation as it goes on. */
	conversation(): AgentConversation {
		return rewound(this.#recorded, this.#rewinds);
	}

	/** Takes the record as it now stands. */
	read(recorded: AgentConversation): void {
		this.#recorded = recorded;
	}

	/** The point a step on `page` goes back to; null for any other step, or where nothing tells which. */
	target(page: AgentPage | null, step: AgentPageStep): RewindPoint | null {
		if (page === null || !listsMessages(page)) return null;
		const picks = step.kind === 'go-back' || (step.kind === 'press' && step.key === 'enter');
		if (!picks || step.row === null) return null;
		return listedPoint(this.conversation(), page, step.row);
	}

	/** The Agent went back to `point`. */
	wentTo(point: RewindPoint): void {
		const rewind = rewindTo(this.#recorded, point, Date.now());
		if (rewind === null) return;
		this.#rewinds = [...this.#rewinds, rewind];
		this.#note(rewind);
	}
}
