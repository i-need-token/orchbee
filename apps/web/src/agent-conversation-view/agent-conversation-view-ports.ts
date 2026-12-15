import type {
	ConversationContent,
	ConversationContentReference,
	ConversationLink,
} from '../agent-conversation-model';
import type { MarkdownMessagePorts } from '../markdown-preview';

/** What the view asks of the application that shows it. */
export interface AgentConversationViewPorts {
	/**
	 * Reads what the conversation names by reference. The view asks only for what shows, such as an
	 * image, or what someone opens, such as a long output in full.
	 */
	readonly readContent: (reference: ConversationContentReference) => Promise<ConversationContent>;
	/** Whether the application can show a conversation a step links to, as a subagent's own. */
	readonly canOpenConversation: (link: ConversationLink) => boolean;
	readonly openConversation: (link: ConversationLink) => void;
	readonly highlight: MarkdownMessagePorts['highlight'];
	/** Opens what a link in a message names. */
	readonly openLink: MarkdownMessagePorts['openLink'];
}
