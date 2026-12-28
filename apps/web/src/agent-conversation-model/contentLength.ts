import type { ConversationContent } from './agent-conversation';

/** How much of a conversation's content is held: a text's UTF-16 code units, or a picture's bytes. */
export function contentLength(content: ConversationContent): number {
	switch (content.kind) {
		case 'picture':
			return content.picture.size;
		case 'read':
			return content.text.length;
		case 'unreadable':
			return 0;
	}
}
