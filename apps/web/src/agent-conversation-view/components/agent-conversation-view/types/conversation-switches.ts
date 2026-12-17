/** One way to another conversation of the same Agent. */
export interface ConversationWay {
	/** Why the person cannot take it now, in words for them; null where they can. */
	readonly held: string | null;
	/** Whether the Agent is taking it. */
	readonly underWay: boolean;
	/** Takes it; `refused` hears where the Agent did not, besides what the view says of it. */
	readonly take: (refused?: () => void) => void;
}

/** The ways to another conversation, each null where the Agent takes it only in its terminal, if at all. */
export interface ConversationSwitches {
	/** To a new one. */
	readonly fresh: ConversationWay | null;
	/** To an earlier one, which the person picks from the Agent's own list. */
	readonly earlier: ConversationWay | null;
	/** Back to the one before this one, which has nothing in it yet. */
	readonly previous: ConversationWay | null;
	/** Whether the Agent is taking one of them, when nothing else goes to it. */
	readonly underWay: boolean;
}
