import { createContext, useContext } from 'react';

import type { AgentConversationSource } from '../../../../agent-conversation-model';
import type { MarkdownMessagePorts } from '../../../../markdown-preview';
import type {
	AgentConversationViewPorts,
	ConversationActions,
} from '../../../agent-conversation-view-ports';
import type { ConversationClock } from '../../../ConversationClock';
import type { ConversationContents } from '../../../ConversationContents';
import type { ConversationLinks } from '../../../ConversationLinks';
import type { ConversationOutbox } from '../../../ConversationOutbox';
import type { ShownChanges } from '../../../ShownChanges';
import type { LinkChoice } from '../../../../link-bar';
import type {
	ChangesRow,
	ConversationRow,
	RewindLoss,
	StepRow,
} from '../../../../agent-conversation-policy';
import type { MarkdownMessageComponent } from '../hooks/useMarkdownMessage';

/**
 * What every row of one conversation view reads, which stays the same while the view shows, but for
 * the day, which moves on at midnight.
 */
export interface ConversationViewCapabilities {
	/** The time the counters of what is under way show, which stands still while the view is hidden. */
	readonly clock: ConversationClock;
	readonly contents: ConversationContents;
	/** The pictures on the Agent's computer that show, by `pictureReference`. */
	readonly pictures: ConversationContents;
	/** What the cards show of the conversations they link to, as a subagent's last steps. */
	readonly links: ConversationLinks;
	/** Shows a message's Markdown; null where its chunk failed to load, and messages show as text. */
	readonly markdown: MarkdownMessageComponent | null;
	readonly messagePorts: MarkdownMessagePorts;
	readonly ports: AgentConversationViewPorts;
	/** Shows what the name of a file or a folder offers, or opens the file at once, as it was chosen. */
	readonly followFile: (path: string, choice: LinkChoice) => void;
	/** Shows what a link offers, or opens what it names at once, as it was chosen. */
	readonly followLink: (href: string, choice: LinkChoice) => void;
	/** What the Agent takes from the person now, as the feed gives it. */
	readonly actions: Partial<ConversationActions>;
	/** The Agent the conversation is with, whose setting values the view writes in Orchbee's words. */
	readonly source: AgentConversationSource;
	/** The messages the view sent that the Agent has not confirmed, which the person can take back. */
	readonly outbox: ConversationOutbox;
	/** The folder the Agent worked in, against which a command's own folder shows. */
	readonly workspace: string | null;
	/** Keeps a row where it shows while it changes height, as its content loads. */
	readonly hold: (key: string) => void;
	/** Opens or folds a row, which keeps its place while the rows after it move. */
	readonly toggle: (row: ConversationRow, open: boolean) => void;
	/** Opens or folds a part inside a row, such as a long output shown in full. */
	readonly togglePart: (row: ConversationRow, part: string, open: boolean) => void;
	/** Folds the fold line kept at the top, which then shows where it was kept. */
	readonly foldFromTop: (row: ConversationRow) => void;
	/** Which changes show, in a card at one of the rows or in the window for all of a turn's. */
	readonly changes: ShownChanges;
	/**
	 * Shows what the turn of a list of files changed in one of them, by its path, or in the first, or
	 * what a step changed; answers whether the turn's changes hold it, as they hold none that failed.
	 */
	readonly showChanges: (row: ChangesRow | StepRow, path: string | null) => boolean;
	/** Has all that the turn changed show in the window, from what the card shows on. */
	readonly enlargeChanges: () => void;
	readonly closeChanges: () => void;
	/** Opens the rows that hold a row, outermost first, and brings that row into sight. */
	readonly reveal: (scope: string, opens: readonly string[], key: string) => void;
	/** What going back to before a message of the person's changes with it, as far as the conversation tells. */
	readonly lostBackTo: (messageId: string) => RewindLoss;
	/** Shows the conversation's end with the keys in the input box, once the person had it go back. */
	readonly wentBack: () => void;
	/**
	 * Has the Agent go to another conversation of its own, by its id, once it is free to; the view
	 * says so where it did not.
	 */
	readonly goToConversation: (conversationId: string) => void;
	/** Brings an item of the conversation into sight, opening what holds it; nothing where none shows it. */
	readonly revealItem: (itemId: string) => void;
	/**
	 * Whether the view shows as on a screen without hover, as a touch screen, whose long press is
	 * the system's.
	 */
	readonly touch: boolean;
	/** The start of the day it is now, which a message's time is dated against. */
	readonly today: number;
}

export const ConversationViewContext = createContext<ConversationViewCapabilities | null>(null);

export function useConversationView(): ConversationViewCapabilities {
	const capabilities = useContext(ConversationViewContext);
	if (capabilities === null)
		throw new Error('A conversation row shows outside a conversation view.');
	return capabilities;
}
