import * as React from 'react';

import type { ConversationIsland } from '../../../../../../../../../../../agent-conversation-island';
import type { AgentConversationLiveModule } from '../../../../../../../../../../../agent-conversation-live';
import type {
	AgentConversationViewPorts,
	ConversationActions,
	ConversationFeed,
	ConversationFocusRequest,
	ConversationSnapshot,
} from '../../../../../../../../../../../agent-conversation-view';
import { StartFeed } from '../../model/StartFeed';

interface StartConversationProps {
	readonly actions: Partial<ConversationActions>;
	readonly focusRequest: ConversationFocusRequest | null;
	readonly hoverless: boolean;
	readonly island: ConversationIsland | null;
	readonly module: AgentConversationLiveModule;
	readonly ports: AgentConversationViewPorts;
	/** What the page shows now, which the view reads as each one comes. */
	readonly snapshot: ConversationSnapshot;
}

/** The conversation view of a new conversation's page, reading each snapshot the page builds. */
export function StartConversation({
	actions,
	focusRequest,
	hoverless,
	island,
	module,
	ports,
	snapshot,
}: StartConversationProps): React.ReactNode {
	const [shown] = React.useState(() => new StartFeed(snapshot));
	React.useLayoutEffect(() => shown.show(snapshot), [shown, snapshot]);
	const feed = React.useMemo(
		(): ConversationFeed => ({
			actions,
			current: shown.current,
			now: shown.now,
			subscribe: shown.subscribe,
		}),
		[actions, shown],
	);
	const { AgentConversationView } = module;
	return (
		<AgentConversationView
			feed={feed}
			focusRequest={focusRequest}
			hoverless={hoverless}
			island={island}
			ports={ports}
			revealRequest={null}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
