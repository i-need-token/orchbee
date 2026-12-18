import type { ConversationEarlierList } from '../../../agent-conversation-view-ports';

/** One way to another conversation of the same Agent. */
export interface ConversationWay {
	/** Why the person cannot take it now, in words for them; null where they can. */
	readonly held: string | null;
	/** Whether the Agent is taking it. */
	readonly underWay: boolean;
	/** Takes it; `refused` hears where the Agent did not, besides what the view says of it. */
	readonly take: (refused?: () => void) => void;
}

/** The view's own list of the Agent's earlier conversations, while it is open. */
export interface ConversationEarlierPicker {
	/** Lists them, the newest first; null where they could not be listed. */
	readonly load: () => Promise<ConversationEarlierList | null>;
	/** Goes to the one picked, which closes the list. */
	readonly pick: (conversationId: string) => void;
	readonly close: () => void;
	/** Why the person cannot go to another now, in words for them; null where they can. */
	readonly held: string | null;
	/** The ID of the conversation that shows, which the list leaves out. */
	readonly current: string;
}

/** The ways to another conversation, each null where the conversation cannot take it for the Agent. */
export interface ConversationSwitches {
	/** To a new one. */
	readonly fresh: ConversationWay | null;
	/**
	 * To an earlier one, which the person picks from the view's own list where the Agent's
	 * conversations can be listed, and from the Agent's own list otherwise.
	 */
	readonly earlier: ConversationWay | null;
	/** The view's own list of earlier conversations while it is open; null while it is not. */
	readonly picker: ConversationEarlierPicker | null;
	/** Back to the one before this one, which has nothing in it yet. */
	readonly previous: ConversationWay | null;
	/** Whether the Agent is taking one of them, when nothing else goes to it. */
	readonly underWay: boolean;
}
