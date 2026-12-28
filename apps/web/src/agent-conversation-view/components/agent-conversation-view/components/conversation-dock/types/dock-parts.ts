import type { RefObject } from 'react';

import type { AgentConversation } from '../../../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationHindrance,
	ConversationRecentCommands,
	ConversationStatusLineLook,
} from '../../../../../agent-conversation-view-ports';
import type { ConversationShortcutAction } from '../../../../../agent-conversation-shortcuts';
import type { ConversationClock } from '../../../../../ConversationClock';
import type { ConversationOutbox } from '../../../../../ConversationOutbox';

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
	/** Moves focus to the box; false where it takes no text. */
	readonly focus: () => boolean;
	/** Whether focus is in the box with nothing typed there, so that it may move on by itself. */
	readonly rests: () => boolean;
	/** Adds `text` to the end of the draft, a blank line after what the draft holds. */
	readonly appendToDraft: (text: string) => void;
	/** Whether the next message can quote what the person selected, as the box takes text. */
	readonly takesQuotes: () => boolean;
	/** Has the next message quote `text`, for the person to go on writing in the box. */
	readonly addQuote: (text: string) => void;
	/**
	 * Says above the box what did not work, with the Agent's reason where it gave one; where that
	 * names what stood in the way, `cause`, the line leaves once that is over.
	 */
	readonly noteFailure: (
		said: string,
		reason: string | null,
		cause?: ConversationHindrance,
	) => void;
	/** Asks the Agent to stop its turn; false where it has none to stop, or cannot be stopped from here. */
	readonly stop: () => boolean;
	/**
	 * Sends the message to a busy Agent the other common way than Enter does; false where the box
	 * holds nothing to send that way.
	 */
	readonly sendOtherWay: () => boolean;
}

/** What a part above the input box, as the Agent's requests, lets the rest of the dock do with it. */
export interface DockCardHandle {
	/** Moves focus to what shows there; false where nothing does. */
	readonly focus: () => boolean;
}

/** What the Agent's requests let the rest of the dock do with them. */
export interface DockRequestsHandle extends DockCardHandle {
	/**
	 * Gives the request that shows the keys as a whole, where none of its answers takes them; false
	 * where none shows.
	 */
	readonly rest: () => boolean;
}

/** The view's shortcuts that act on the dock: the rest act on the conversation above it. */
export type DockShortcutAction = Extract<
	ConversationShortcutAction,
	'focus-request' | 'interrupt' | 'send-other-way' | 'stop'
>;

/** What a conversation's dock lets the view around it do with it. */
export interface ConversationDockHandle {
	/** Does what one of the view's shortcuts asks; false where the dock has nothing to do for it. */
	readonly run: (action: DockShortcutAction) => boolean;
	/** Moves focus to the input box; false where none takes text. */
	readonly focusInput: () => boolean;
	/** Whether the next message can quote what the person selected; false where no box takes text. */
	readonly takesQuotes: () => boolean;
	/** Has the next message quote `text`, for the person to go on writing in the input box. */
	readonly addQuote: (text: string) => void;
	/**
	 * Says above the input box what did not work, with the Agent's reason where it gave one; where
	 * that names what stood in the way, `cause`, the line leaves once that is over.
	 */
	readonly noteFailure: (
		said: string,
		reason: string | null,
		cause?: ConversationHindrance,
	) => void;
}

/**
 * What comes before a message can go: what stands above the input box, as a question, a step the
 * Agent stopped for, a screen of its own that nothing here can read, or a request nothing here can
 * read, which leaves the person nothing to do; or the start of an Agent in an earlier conversation,
 * which only takes one there.
 */
export type ComposerWait = 'question' | 'screen' | 'start' | 'step-above' | 'unread-request';

/** What the input box takes from the view around it, the same object while the view shows. */
export interface ComposerHost {
	/** The time the counters of what is under way show. */
	readonly clock: ConversationClock;
	/** The whole view, where files from outside drop into the box. */
	readonly dropArea: RefObject<HTMLElement | null>;
	/** The time the conversation's moment stands at now, as its feed gives it. */
	readonly now: () => number;
	readonly outbox: ConversationOutbox;
	readonly ports: Pick<
		AgentConversationViewPorts,
		| 'canOpenConversation'
		| 'offerInput'
		| 'openConversation'
		| 'openFile'
		| 'pickFiles'
		| 'placesOf'
		| 'readContent'
		| 'readImage'
		| 'shortcutPlatform'
		| 'showTerminal'
	>;
	/** The conversation as it stands, whose messages the box recalls. */
	readonly conversation: () => AgentConversation;
	/** Has the list follow the conversation's end again, as after a message is sent. */
	readonly followEnd: () => void;
	/** The commands the person ran from the box lately, which its "/" menu lists first. */
	readonly recentCommands: ConversationRecentCommands;
	/** How the person has the Agent's status line under the box shown. */
	readonly statusLineLook: ConversationStatusLineLook;
}
