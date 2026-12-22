import { agentConversationMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { ConversationErrorCause } from '../../../../agent-conversation-model';

const messages = agentConversationMessages;

const SUMMARIES: Readonly<Record<ConversationErrorCause, MessageDescriptor>> = {
	account: messages.errorAccount,
	'cut-off': messages.errorCutOff,
	network: messages.errorNetwork,
	other: messages.errorTitle,
	refused: messages.errorRefused,
	server: messages.errorServer,
	'sign-in': messages.errorSignIn,
	'too-long': messages.errorTooLong,
	'usage-limit': messages.errorUsageLimit,
};

/** What an error was, in a few words of the product's own. */
export function errorSummary(intl: IntlShape, cause: ConversationErrorCause): string {
	return intl.formatMessage(SUMMARIES[cause]);
}

/** Whether what happened is told only by the Agent's own words, as for no kind we know. */
export function toldByWords(cause: ConversationErrorCause): boolean {
	return cause === 'other' || cause === 'account';
}
