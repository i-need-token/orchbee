import type { ConversationContentReference } from '../../../../agent-conversation-model';
import type { ConversationContentState } from '../../../ConversationContents';
import { useConversationView } from '../contexts/conversation-view-context';
import { useContent } from './useContent';

/**
 * What a reference names, which the view reads from its source once a row that shows it does and
 * keeps for the rows that show it again; idle for no reference, which reads nothing.
 */
export function useConversationContent(
	reference: ConversationContentReference | null,
): ConversationContentState {
	return useContent(useConversationView().contents, reference);
}
