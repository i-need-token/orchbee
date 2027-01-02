import * as React from 'react';

import type { ConversationHeading } from '../../../../../../../../agent-conversation-view';
import { subscribeToNothing } from '../../../../../../../utils/subscribeToNothing';
import type { PanelConversationHeading } from '../../../../../model/PanelConversationHeading';

/** What a header above no conversation reads where one's heading would be. */
const noHeading = (): null => null;

/** What names the conversation below a header, as its view tells it; null while none shows. */
export function useShownHeading(
	conversation: PanelConversationHeading | undefined,
): ConversationHeading | null {
	const read = conversation?.current ?? noHeading;
	return React.useSyncExternalStore(conversation?.subscribe ?? subscribeToNothing, read, read);
}
