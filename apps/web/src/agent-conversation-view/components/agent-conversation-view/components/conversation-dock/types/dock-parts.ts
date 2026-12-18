import type { AgentConversation } from '../../../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationHindrance,
	ConversationRecentCommands,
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
	/** Adds `text` to the end of the draft, a blank line after what the draft holds. */
	readonly appendToDraft: (text: string) => void;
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

/** What the requests at the top of the dock let the rest of it do with them. */
export interface PendingDockHandle {
	/** Moves focus to the request that shows; false where none shows. */
	readonly focus: () => boolean;
}

/** The view's shortcuts that act on the dock: the rest act on the conversation above it. */
export type DockShortcutAction = Extract<
	ConversationShortcutAction,
	'focus-request' | 'send-other-way' | 'stop'
>;

/** What a conversation's dock lets the view around it do with it. */
export interface ConversationDockHandle {
	/** Does what one of the view's shortcuts asks; false where the dock has nothing to do for it. */
	readonly run: (action: DockShortcutAction) => boolean;
	/** Moves focus to the input box; false where none takes text. */
	readonly focusInput: () => boolean;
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
 * What the Agent waits on that the person deals with before a message can go: a question the view
 * shows, a step shown above the input box, something the view cannot show, a pick from its own list
 * of earlier conversations, which the view's own list stands in for, or a page of its own that asks
 * nothing in its input box's place, which the view offers to close above the input box.
 */
export type ComposerWait = 'question' | 'step-above' | 'unshown' | 'agent-list' | 'agent-page';

/** What the input box takes from the view around it, the same object while the view shows. */
export interface ComposerHost {
	/** The time the counters of what is under way show. */
	readonly clock: ConversationClock;
	/** The time the conversation's moment stands at now, as its feed gives it. */
	readonly now: () => number;
	readonly outbox: ConversationOutbox;
	readonly ports: Pick<
		AgentConversationViewPorts,
		'canOpenConversation' | 'openConversation' | 'pickFiles' | 'shortcutPlatform'
	>;
	/** The conversation as it stands, whose messages the box recalls. */
	readonly conversation: () => AgentConversation;
	/** Has the list follow the conversation's end again, as after a message is sent. */
	readonly followEnd: () => void;
	/** The commands the person ran from the box lately, which its "/" menu lists first. */
	readonly recentCommands: ConversationRecentCommands;
}
