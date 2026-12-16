import { useImperativeHandle, type ReactNode, type Ref } from 'react';

import type { PendingRequest, PlanProgress } from '../../../../../../../agent-conversation-model';
import type { ConversationActions } from '../../../../../../agent-conversation-view-ports';
import type { ConversationDockLinks, PendingDockHandle } from '../../types/dock-parts';

interface PendingDockProps {
	readonly ref?: Ref<PendingDockHandle> | undefined;
	readonly pending: readonly PendingRequest[];
	readonly plan: PlanProgress | null;
	readonly actions: Partial<ConversationActions>;
	/** Hands focus back to the input box, and what was typed into a request that went void to its draft. */
	readonly links: ConversationDockLinks;
	/** Brings an item of the conversation into sight, as the plan a review is about. */
	readonly revealItem: (itemId: string) => void;
}

/** What the Agent asks of the person, one request at a time, and the plan it keeps. */
export function PendingDock({ ref }: PendingDockProps): ReactNode {
	useImperativeHandle(ref, () => ({ focus: () => false }), []);
	return null;
}
