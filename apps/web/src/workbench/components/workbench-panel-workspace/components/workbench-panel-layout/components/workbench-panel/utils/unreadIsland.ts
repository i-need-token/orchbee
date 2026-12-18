import { workbenchMessages, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationIsland } from '../../../../../../../../agent-conversation-island';

interface UnreadIslandWays {
	/** The Agent's product name. */
	readonly agent: string;
	/** The command the person sent that opened the screen, as `/config`; null for none. */
	readonly command: string | null;
	/** Whether the person asked to open it here, which shows the Agent's screen. */
	readonly opened: boolean;
	/** Shows the Agent's screen, to go on with it there. */
	readonly open: () => void;
	/** Puts the Agent's screen away again, leaving the line that says it shows. */
	readonly putAway: () => void;
	/** Switches the Panel to its terminal, as its header does. */
	readonly toTerminal: () => void;
	readonly screen: (inputRequest: number) => ReactNode;
}

/**
 * The conversation's place for a screen the Agent shows that the conversation cannot show, as one a
 * command opens: until the person asks for it, only a line that says so, naming their command where
 * one they sent from here opened it, with the ways to open it here or in the terminal; once they ask,
 * the Agent's screen under it, until they put it away or the Agent no longer shows it. The Agent's
 * screen never shows by itself.
 */
export function unreadIsland(
	intl: IntlShape,
	{ agent, command, open, opened, putAway, screen, toTerminal }: UnreadIslandWays,
): ConversationIsland {
	const collapseLabel = intl.formatMessage(workbenchMessages.panelConversationIslandCollapse);
	const terminal = {
		label: intl.formatMessage(workbenchMessages.panelConversationToTerminal),
		run: toTerminal,
	};
	if (opened) {
		return {
			collapseLabel,
			kind: 'typing',
			onCollapse: putAway,
			screen,
			title: intl.formatMessage(workbenchMessages.panelConversationAreaScreen, { agent }),
			ways: [terminal],
		};
	}
	return {
		collapseLabel,
		kind: 'typing',
		onCollapse: null,
		screen: null,
		title:
			command === null
				? intl.formatMessage(workbenchMessages.panelConversationUnreadCard, { agent })
				: intl.formatMessage(workbenchMessages.panelConversationCommandCard, { command }),
		ways: [
			{ label: intl.formatMessage(workbenchMessages.panelConversationOpenHere), run: open },
			terminal,
		],
	};
}
