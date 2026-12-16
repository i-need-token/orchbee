/**
 * What the parts of a conversation's dock do with each other: a request hands focus back to the input
 * box, and what was typed into a request that went void to the box's draft; the input box hands focus
 * to the request that shows.
 */
export interface ConversationDockLinks {
	readonly focusComposer: () => void;
	/** False where no request shows. */
	readonly focusPending: () => boolean;
	readonly appendToDraft: (text: string) => void;
}

/** What the input box lets the rest of its dock do with it. */
export interface ComposerHandle {
	readonly focus: () => void;
	/** Adds `text` to the end of the draft, a blank line after what the draft holds. */
	readonly appendToDraft: (text: string) => void;
}

/** What the requests at the top of the dock let the rest of it do with them. */
export interface PendingDockHandle {
	/** Moves focus to the request that shows; false where none shows. */
	readonly focus: () => boolean;
}
