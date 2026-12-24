import { terminalSettingsMessages, workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchAgentStartReturn } from '../../../../../../../../../model/WorkbenchAgentStarts';

const messages = workbenchMessages;

/**
 * Why a new conversation's start went back to its draft and what to do now, in the person's words,
 * `agent` naming the Agent. A shell Orchbee cannot start the Agent from is named by where it is
 * changed, in the Settings' own labels.
 */
export function startFailureText(
	intl: IntlShape,
	reason: WorkbenchAgentStartReturn,
	agent: string,
): string {
	switch (reason) {
		case 'busy':
			return intl.formatMessage(messages.panelConversationStartBusy);
		case 'exited':
			return intl.formatMessage(messages.panelConversationStartExited, { agent });
		case 'exited-blank':
			return intl.formatMessage(messages.panelConversationStartExitedBlank, { agent });
		case 'failed':
			return intl.formatMessage(messages.panelConversationStartFailed, { agent });
		case 'gone':
			return intl.formatMessage(messages.panelConversationStartGone);
		case 'never-ran':
			return intl.formatMessage(messages.panelConversationStartNeverRan, { agent });
		case 'never-ran-blank':
			return intl.formatMessage(messages.panelConversationStartNeverRanBlank, { agent });
		case 'not-sent':
			return intl.formatMessage(messages.panelConversationStartNotSent);
		case 'prompt-unconfirmed':
			return intl.formatMessage(messages.panelConversationStartPromptUnconfirmed, { agent });
		case 'terminal-too-old':
			return intl.formatMessage(messages.panelConversationStartTerminalTooOld, { agent });
		case 'unavailable':
			return intl.formatMessage(messages.panelConversationStartUnavailable, { agent });
		case 'unknown':
			return intl.formatMessage(messages.panelConversationStartUnknown, { agent });
		case 'unsupported-shell': {
			const place = [
				terminalSettingsMessages.title,
				terminalSettingsMessages.pageCategoryTerminal,
				terminalSettingsMessages.pageGroupLaunchProfiles,
			]
				.map((label) => intl.formatMessage(label))
				.join(' › ');
			return intl.formatMessage(messages.panelConversationStartUnsupportedShell, {
				agent,
				button: intl.formatMessage(terminalSettingsMessages.pageProfilesUseAsDefault),
				place,
			});
		}
	}
}
