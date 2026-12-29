import {
	agentConversationComposerMessages,
	workbenchMessages,
	type IntlShape,
} from '@orchbee/i18n';

import type { WorkbenchConversationShown } from '../../../../../../../model/WorkbenchConversationSessions';

/**
 * What a Panel says of the conversation of the Agent in its main terminal while there is none to
 * show, and why, in the Agent's name.
 */
export function conversationStatusText(
	intl: IntlShape,
	shown: Exclude<WorkbenchConversationShown, { kind: 'shown' }>,
	agent: string,
): string {
	switch (shown.kind) {
		case 'locating':
			return intl.formatMessage(workbenchMessages.panelConversationLocating);
		case 'disconnected':
			return intl.formatMessage(agentConversationComposerMessages.disabledDisconnected, { agent });
		case 'opening':
			return intl.formatMessage(workbenchMessages.panelConversationOpening);
		case 'unavailable':
			return intl.formatMessage(workbenchMessages.panelConversationUnavailable);
		case 'unreadable':
			return intl.formatMessage(workbenchMessages.panelConversationUnreadable);
		case 'load-failed':
			return intl.formatMessage(workbenchMessages.panelConversationLoadFailed);
		case 'read-failed':
			return intl.formatMessage(workbenchMessages.panelConversationShowFailed);
		case 'exited':
			return intl.formatMessage(
				shown.opening
					? agentConversationComposerMessages.startStarting
					: agentConversationComposerMessages.disabledEnded,
				{ agent },
			);
		case 'absent':
			switch (shown.reason) {
				case 'no-agent':
					return intl.formatMessage(workbenchMessages.panelConversationNoAgent);
				case 'not-found':
					return intl.formatMessage(workbenchMessages.panelConversationNotFound, { agent });
				// Nothing is left of the one that was deleted.
				case 'deleted':
				case 'not-started':
					return intl.formatMessage(workbenchMessages.panelConversationNotStarted);
				case 'returning':
					return intl.formatMessage(workbenchMessages.panelConversationOpening);
				case 'shared-directory':
					return intl.formatMessage(workbenchMessages.panelConversationSharedDirectory, {
						agent,
					});
				case 'unsupported-agent':
					return intl.formatMessage(workbenchMessages.panelConversationUnsupportedAgent, {
						agent,
					});
			}
	}
}
