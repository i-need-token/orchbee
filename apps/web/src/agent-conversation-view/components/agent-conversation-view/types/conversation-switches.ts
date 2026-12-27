import type {
	ConversationActions,
	ConversationEarlier,
	ConversationEarlierList,
	ConversationListWay,
	ConversationWay,
} from '../../../agent-conversation-view-ports';

/** The Agent's conversations in its folder, for the person to go to one. */
export interface ConversationEarlierListing {
	/** Lists them, the newest first; null where they could not be listed. */
	readonly load: () => Promise<ConversationEarlierList | null>;
	/** As they were last listed here, to show until they are listed again; null where they were not. */
	readonly last: () => ConversationEarlierList | null;
	/** Goes to the one picked: here, or in a new Tab while `inTab` says so. */
	readonly pick: (conversation: ConversationEarlier) => void;
	/** Opens one in a new Tab beside this one, whatever the Agent does here; null where none can. */
	readonly pickInTab: ConversationActions['openConversationInTab'] | null;
	/** Why the person cannot go to another now, in words for them; null where they can. */
	readonly held: string | null;
	/** Why the one picked opens in a new Tab, in words for the person; null while it opens here. */
	readonly inTab: string | null;
	/** The ID of the conversation that shows. */
	readonly current: string;
}

/** Where the view's own list of the Agent's conversations is open. */
export interface ConversationListPlace {
	/** What the person asked for it at, which gets the keys back. */
	readonly at: HTMLElement;
	/** Whether that is a button of its own, a button whose menu has a row for it, or the input box. */
	readonly kind: 'button' | 'input' | 'menu';
}

/** The view's own list of the Agent's conversations, which opens where the person asked for it. */
export interface ConversationEarlierPicker {
	/** Where it is open; null while it is closed. */
	readonly place: ConversationListPlace | null;
	readonly close: () => void;
}

/** The way to an earlier conversation, from a button or from the input box. */
export interface ConversationEarlierWay extends ConversationListWay {
	/** Opens the list above `box`, the input box the person asked for it in, which gets the keys back. */
	readonly openAbove: (box: HTMLElement) => void;
}

/** The ways to another conversation, each null where the conversation cannot take it for the Agent. */
export interface ConversationSwitches {
	/** To a new one. */
	readonly fresh: ConversationWay | null;
	/** To an earlier one, which the person picks from the view's own list. */
	readonly earlier: ConversationEarlierWay | null;
	/** The Agent's conversations; null where they cannot be listed. */
	readonly listing: ConversationEarlierListing | null;
	readonly picker: ConversationEarlierPicker;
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
