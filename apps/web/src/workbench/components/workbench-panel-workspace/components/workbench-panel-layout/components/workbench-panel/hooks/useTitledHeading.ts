import { useMemoizedFn } from '@orchbee/foundation/react';

import type { ConversationHeading } from '../../../../../../../../agent-conversation-view';
import type { WorkbenchAgentPanelViews } from '../../../../../../../model/WorkbenchAgentPanelViews';

/**
 * Shows what names a Panel's conversation in its header, whose title names the Panel's Tab too until
 * the Session sends one; a subagent's names only what shows.
 */
export function useTitledHeading(
	views: WorkbenchAgentPanelViews,
	presentationId: string,
	showHeading: (heading: ConversationHeading | null) => void,
): (heading: ConversationHeading | null) => void {
	return useMemoizedFn((heading: ConversationHeading | null) => {
		if (heading?.trail === null) views.setTitle(presentationId, heading.title);
		showHeading(heading);
	});
}
