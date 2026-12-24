import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type {
	AgentConversationLiveModule,
	LiveInputSources,
} from '../../../../../../../../../../../agent-conversation-live';
import type {
	AgentConversationViewPorts,
	ConversationActions,
	ConversationCommandTime,
	ConversationFeed,
	ConversationFocusRequest,
	ConversationSnapshot,
	ConversationViewKeep,
} from '../../../../../../../../../../../agent-conversation-view';
import { StartFeed } from '../../model/StartFeed';

interface StartConversationProps {
	readonly actions: Partial<ConversationActions>;
	readonly focusRequest: ConversationFocusRequest | null;
	readonly hoverless: boolean;
	/** What the input box takes from where the Agent is to start. */
	readonly input: LiveInputSources;
	readonly keep: ConversationViewKeep;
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
	keep,
	module,
	ports,
	snapshot,
}: StartConversationProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [shown] = React.useState(() => new StartFeed(snapshot));
	React.useLayoutEffect(() => shown.show(snapshot), [shown, snapshot]);
	const inputActions = React.useMemo(() => {
		const taken = module.inputActions(intl, () => shown.current().conversation, input);
		return {
			...taken,
			// The first message is all the Agent takes while it starts, so its commands wait in the box.
			commandTime: (command: string): ConversationCommandTime => {
				const time = taken.commandTime?.(command) ?? 'any-time';
				const starts = (shown.current().start?.progress ?? null) !== null;
				return starts && time === 'any-time' ? 'between-turns' : time;
			},
		};
	}, [input, intl, module, shown]);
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
			keep={keep}
			ports={ports}
			revealRequest={null}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
