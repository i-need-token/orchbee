import { workbenchMessages, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationIsland } from '../../../../../../../../agent-conversation-island';
import type {
	LiveInterfaceRefusal,
	LivePageClose,
} from '../../../../../../../../agent-conversation-live';

interface UnreadIslandWays {
	/** The Agent's product name. */
	readonly agent: string;
	/** The command the person sent that opened the screen, as `/config`; null for none. */
	readonly command: string | null;
	/** How closing the screen from here stands, for a page that asks nothing; null for no close. */
	readonly close: LivePageClose | null;
	/** Closes the page the Agent shows. */
	readonly closePage: () => void;
	/** Why Orchbee did not do what the person asked of the Agent's screen, in their words. */
	readonly refusal: (reason: LiveInterfaceRefusal) => string;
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

/** What the line says: what shows, or what came of the last close of it. */
function title(intl: IntlShape, { agent, close, command, refusal }: UnreadIslandWays): string {
	if (close?.kind === 'refused') {
		return intl.formatMessage(workbenchMessages.panelConversationPageNotClosed, {
			reason: refusal(close.reason),
		});
	}
	if (close?.kind === 'still-open') {
		return intl.formatMessage(workbenchMessages.panelConversationPageStillOpen, { agent });
	}
	return command === null
		? intl.formatMessage(workbenchMessages.panelConversationUnreadCard, { agent })
		: intl.formatMessage(workbenchMessages.panelConversationCommandCard, { command });
}

/**
 * The conversation's place for a screen the Agent shows that the conversation cannot show, as one a
 * command opens: until the person asks for it, only a line that says so, naming their command where
 * one they sent from here opened it, with the ways to open it here or in the terminal, and to close
 * it where it is a page that asks nothing, after which the line says what came of that where the
 * page stays; once they ask, the Agent's screen under it, until they put it away or the Agent no
 * longer shows it, whose own key closes it there. The Agent's screen never shows by itself.
 */
export function unreadIsland(intl: IntlShape, ways: UnreadIslandWays): ConversationIsland {
	const { agent, close, closePage, open, opened, putAway, screen, toTerminal } = ways;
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
	const here = {
		label: intl.formatMessage(workbenchMessages.panelConversationOpenHere),
		run: open,
	};
	const closing = close?.kind === 'closing';
	return {
		collapseLabel,
		kind: 'typing',
		onCollapse: null,
		screen: null,
		title: title(intl, ways),
		ways:
			close === null
				? [here, terminal]
				: [
						here,
						{
							busy: closing,
							label: intl.formatMessage(
								closing
									? workbenchMessages.panelConversationClosingPage
									: workbenchMessages.panelConversationClosePage,
							),
							run: closePage,
						},
						terminal,
					],
	};
}
