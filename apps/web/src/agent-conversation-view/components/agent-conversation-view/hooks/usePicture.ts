import type { ConversationImageNamer } from '../../../agent-conversation-view-ports';
import type { ConversationContentState } from '../../../ConversationContents';
import { useConversationView } from '../contexts/conversation-view-context';
import { pictureReference } from '../utils/picture-reference';
import { useContent } from './useContent';

/**
 * A picture on the Agent's computer as a `data:` URL, read once a row that shows it does and kept
 * for the rows that show it again.
 */
export function usePicture(
	path: string,
	namedBy: ConversationImageNamer,
): ConversationContentState {
	const { pictures } = useConversationView();
	return useContent(pictures, pictureReference(path, namedBy));
}
