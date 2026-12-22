import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type {
	AgentConversationLiveModule,
	LiveInputSources,
} from '../../../../../../../../../../../agent-conversation-live';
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
	/** What the input box takes from where the Agent is to start. */
	readonly input: LiveInputSources;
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
	input,
	module,
	ports,
	snapshot,
}: StartConversationProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [shown] = React.useState(() => new StartFeed(snapshot));
	React.useLayoutEffect(() => shown.show(snapshot), [shown, snapshot]);
	const inputActions = React.useMemo(
		() => module.inputActions(intl, () => shown.current().conversation, input),
		[input, intl, module, shown],
	);
	const feed = React.useMemo(
		(): ConversationFeed => ({
			actions: { ...inputActions, ...actions },
			current: shown.current,
			now: shown.now,
			subscribe: shown.subscribe,
		}),
		[actions, inputActions, shown],
	);
	const { AgentConversationView } = module;
	return (
		<AgentConversationView
			feed={feed}
			focusRequest={focusRequest}
			hoverless={hoverless}
			ports={ports}
			revealRequest={null}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
