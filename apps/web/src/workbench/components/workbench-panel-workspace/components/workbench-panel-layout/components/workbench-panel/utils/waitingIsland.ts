import { workbenchMessages, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationIsland } from '../../../../../../../../agent-conversation-island';

interface WaitingIslandWays {
	/** The Agent's product name. */
	readonly agent: string;
	/** Whether the person asked to answer it here, which shows the Agent's screen. */
	readonly answering: boolean;
	/** Shows the Agent's screen, to answer it there. */
	readonly answer: () => void;
	/** Puts the Agent's screen away again, leaving the line that says it waits. */
	readonly putAway: () => void;
	/** Switches the Panel to its terminal, as its header does. */
	readonly toTerminal: () => void;
	readonly screen: (inputRequest: number) => ReactNode;
}

/**
 * The conversation's place for a screen the Agent waits at that the conversation cannot show as a
 * card: until the person asks for it, only a line that says so, with the ways to answer it here or in
 * the terminal; once they ask, the Agent's screen under it, until they put it away or the Agent no
 * longer waits. The Agent's screen never shows by itself.
 */
export function waitingIsland(
	intl: IntlShape,
	{ agent, answer, answering, putAway, screen, toTerminal }: WaitingIslandWays,
): ConversationIsland {
	const collapseLabel = intl.formatMessage(workbenchMessages.panelConversationIslandCollapse);
	const terminal = {
		label: intl.formatMessage(workbenchMessages.panelConversationToTerminal),
		run: toTerminal,
	};
	if (answering) {
		return {
			collapseLabel,
			kind: 'waiting',
			onCollapse: putAway,
			screen,
			title: intl.formatMessage(workbenchMessages.panelConversationAreaWaiting, { agent }),
			ways: [terminal],
		};
	}
	return {
		collapseLabel,
		kind: 'waiting',
		onCollapse: null,
		screen: null,
		title: intl.formatMessage(workbenchMessages.panelConversationWaitingCard, { agent }),
		ways: [
			{ label: intl.formatMessage(workbenchMessages.panelConversationAnswerHere), run: answer },
			terminal,
		],
	};
}
