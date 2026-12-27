import {
	agentConversationNavigationMessages,
	terminalSettingsMessages,
	workbenchMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { WorkbenchAgentStartReturn } from '../../../../../../../../../model/WorkbenchAgentStarts';

type Reasons = Readonly<Record<WorkbenchAgentStartReturn, MessageDescriptor>>;

/** For a new conversation, whose first message is back in its box to send again. */
const NEW: Reasons = {
	busy: workbenchMessages.panelConversationStartBusy,
	exited: workbenchMessages.panelConversationStartExited,
	'exited-blank': workbenchMessages.panelConversationStartExitedBlank,
	failed: workbenchMessages.panelConversationStartFailed,
	gone: workbenchMessages.panelConversationStartGone,
	'never-ran': workbenchMessages.panelConversationStartNeverRan,
	'never-ran-blank': workbenchMessages.panelConversationStartNeverRanBlank,
	'not-sent': workbenchMessages.panelConversationStartNotSent,
	'prompt-unconfirmed': workbenchMessages.panelConversationStartPromptUnconfirmed,
	'terminal-too-old': workbenchMessages.panelConversationStartTerminalTooOld,
	unavailable: workbenchMessages.panelConversationStartUnavailable,
	unknown: workbenchMessages.panelConversationStartUnknown,
	'unsupported-shell': workbenchMessages.panelConversationStartUnsupportedShell,
};

/** For an earlier one, where nothing was sent and the person opens it again. */
const EARLIER: Reasons = {
	...NEW,
	busy: agentConversationNavigationMessages.unopenedBusy,
	failed: agentConversationNavigationMessages.unopenedFailed,
	'not-sent': agentConversationNavigationMessages.unopenedNotSent,
	'terminal-too-old': agentConversationNavigationMessages.unopenedTerminalTooOld,
	unavailable: agentConversationNavigationMessages.unopenedUnavailable,
	unknown: agentConversationNavigationMessages.unopenedUnknown,
	'unsupported-shell': agentConversationNavigationMessages.unopenedUnsupportedShell,
};

/**
 * Why a start went back to its draft and what to do now, in the person's words, `agent` naming the
 * Agent and `conversation` saying whether it was to start in a new one or an earlier one. A shell
 * Orchbee cannot start the Agent from is named by where it is changed, in the Settings' own labels.
 */
export function startFailureText(
	intl: IntlShape,
	reason: WorkbenchAgentStartReturn,
	agent: string,
	conversation: 'earlier' | 'new',
): string {
	const place = [
		terminalSettingsMessages.title,
		terminalSettingsMessages.pageCategoryTerminal,
		terminalSettingsMessages.pageGroupLaunchProfiles,
	]
		.map((label) => intl.formatMessage(label))
		.join(' › ');
	return intl.formatMessage((conversation === 'new' ? NEW : EARLIER)[reason], {
		agent,
		button: intl.formatMessage(terminalSettingsMessages.pageProfilesUseAsDefault),
		place,
	});
}
