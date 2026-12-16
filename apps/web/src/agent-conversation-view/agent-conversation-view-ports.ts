import type {
	AgentConversation,
	ConversationActivity,
	ConversationContent,
	ConversationContentReference,
	ConversationLink,
} from '../agent-conversation-model';
import type { ConversationPlace, SubagentSibling } from '../agent-conversation-policy';
import type { MarkdownMessagePorts } from '../markdown-preview';

/** Where a subagent's conversation was opened from, which the way back to it names. */
export interface ConversationOrigin {
	/** The step that started the subagent, which going back brings into sight. */
	readonly itemId: string;
	readonly name: string | null;
	/** The subagents started with it, itself among them; empty for one started alone. */
	readonly siblings: readonly SubagentSibling[];
}

/** What a conversation's source holds at one moment. */
export interface ConversationSnapshot {
	readonly conversation: AgentConversation;
	/** What the Agent is doing now; null for a conversation read from a record, which tells nothing of now. */
	readonly activity: ConversationActivity | null;
	/**
	 * How tall the start of the conversation still being read is guessed to be, which a placeholder
	 * stands for; null once the whole record is read.
	 */
	readonly placeholderHeight: number | null;
}

/**
 * Where a view takes the conversation it shows from: what it holds now, word each time that changes,
 * and the time its moment stands at. A record read from a file changes as the rest of it is read; a
 * running Agent or a replay of one changes as each part arrives, at most once a frame.
 */
export interface ConversationFeed {
	/** The same object until something changes. */
	readonly current: () => ConversationSnapshot;
	readonly subscribe: (listener: () => void) => () => void;
	/** The time the snapshot stands at: the clock's for a running Agent, a replay's own for a replay. */
	readonly now: () => number;
}

/** What the view asks of the application that shows it. */
export interface AgentConversationViewPorts {
	/**
	 * Reads what the conversation names by reference. The view asks only for what shows, such as an
	 * image, or what someone opens, such as a long output in full.
	 */
	readonly readContent: (reference: ConversationContentReference) => Promise<ConversationContent>;
	/** Whether the application can show a conversation a step links to, as a subagent's own. */
	readonly canOpenConversation: (link: ConversationLink) => boolean;
	readonly openConversation: (link: ConversationLink, origin: ConversationOrigin) => void;
	/**
	 * Reads a conversation a step links to, for what a subagent's card shows of it; null where it
	 * cannot be read.
	 */
	readonly readConversation: (link: ConversationLink) => Promise<AgentConversation | null>;
	readonly highlight: MarkdownMessagePorts['highlight'];
	/** Opens what a link in a message names. */
	readonly openLink: MarkdownMessagePorts['openLink'];
}

/** The way back from a subagent's conversation to the conversations it was opened from. */
export interface ConversationTrail {
	/** The conversations it was opened from, the main one first, each of which its part goes back to. */
	readonly ancestors: readonly {
		readonly name: string | null;
		readonly back: () => void;
	}[];
	/** The subagent whose conversation shows. */
	readonly name: string | null;
	/** The subagents started with it, itself among them, which its part switches between. */
	readonly siblings: readonly SubagentSibling[];
	/** The step that started the subagent whose conversation shows, which marks it among them. */
	readonly stepId: string;
	readonly switchTo: (sibling: SubagentSibling) => void;
}

/** Where the view is asked to bring into sight: an item, or a row's place as the policy found it. */
export type ConversationRevealTarget =
	| { readonly kind: 'item'; readonly itemId: string }
	| { readonly kind: 'place'; readonly place: ConversationPlace };

/** A request to bring a place into sight, which a new serial makes again for the same place. */
export interface ConversationRevealRequest {
	readonly target: ConversationRevealTarget;
	readonly serial: number;
}
