import type {
	ConversationContent,
	ConversationContentReference,
} from '../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationImageNamer,
} from '../../../agent-conversation-view-ports';

/** What names a picture among those a view keeps: whose words name it, and its path. */
export function pictureReference(
	path: string,
	namedBy: ConversationImageNamer,
): ConversationContentReference {
	return { token: `${namedBy} ${path}` };
}

/** Reads the picture a reference made here names. */
export function readPicture(
	readImage: AgentConversationViewPorts['readImage'],
	{ token }: ConversationContentReference,
): Promise<ConversationContent> {
	const at = token.indexOf(' ');
	const namedBy = token.slice(0, at) === 'person' ? 'person' : 'agent';
	return readImage?.(token.slice(at + 1), namedBy) ?? Promise.resolve({ kind: 'unreadable' });
}
