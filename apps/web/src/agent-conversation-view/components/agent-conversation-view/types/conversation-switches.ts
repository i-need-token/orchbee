import type {
	ConversationEarlierList,
	ConversationWay,
} from '../../../agent-conversation-view-ports';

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
	/** To a copy of this one; null also while nothing is in it to copy. */
	readonly copy: ConversationWay | null;
	/** On with this one once the Agent exited, under the name `label`; null while it starts or runs. */
	readonly reopen: (ConversationWay & { readonly label: string }) | null;
	/** Goes back to the conversation with this ID, which this one came from, or says why it cannot. */
	readonly goTo: (conversationId: string) => void;
	/**
	 * What the Agent does for the way it takes to another conversation, when nothing goes to it here;
	 * null for none.
	 */
	readonly underWay: string | null;
}
