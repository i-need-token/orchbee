import type { ConversationSendMode } from '../../../../../../../../agent-conversation-model';

/**
 * The other common way a busy Agent takes a message than its default, which Ctrl+Enter, or ⌘+Enter,
 * sends with: into the turn under way where the default waits for its end, and the other way round;
 * null where the Agent takes no such other way.
 */
export function otherSendWay(modes: readonly ConversationSendMode[]): ConversationSendMode | null {
	const [main] = modes;
	if (main === 'after-turn' && modes.includes('into-turn')) return 'into-turn';
	if (main === 'into-turn' && modes.includes('after-turn')) return 'after-turn';
	return null;
}
