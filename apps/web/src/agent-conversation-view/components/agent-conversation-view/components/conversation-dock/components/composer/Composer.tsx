import { useImperativeHandle, type ReactNode, type Ref } from 'react';

import type {
	ConversationActions,
	ConversationSnapshot,
} from '../../../../../../agent-conversation-view-ports';
import type { ComposerHandle, ConversationDockLinks } from '../../types/dock-parts';

interface ComposerProps {
	readonly ref?: Ref<ComposerHandle> | undefined;
	readonly snapshot: ConversationSnapshot;
	readonly actions: Partial<ConversationActions>;
	/** Hands focus to the request that shows. */
	readonly links: ConversationDockLinks;
	/** Brings an item of the conversation into sight, as the step that started a background task. */
	readonly revealItem: (itemId: string) => void;
}

/**
 * The input box with the Agent's background tasks and queued messages above it, and its model,
 * effort, modes, context and usage below.
 */
export function Composer({ ref }: ComposerProps): ReactNode {
	useImperativeHandle(ref, () => ({ appendToDraft: () => undefined, focus: () => undefined }), []);
	return null;
}
