import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { ConversationActions } from '../../../../agent-conversation-view';
import type { LiveFileStore, LiveStoredFile } from '../../../agent-conversation-live-contract';

type NotStored = Extract<LiveStoredFile, { readonly kind: 'failed' }>['reason'];

const messages = agentConversationComposerMessages;

/** Why a file was not stored where the Agent runs, for another try to change. */
const REASONS: Readonly<Record<NotStored, MessageDescriptor | null>> = {
	'no-space': messages.attachmentNoSpace,
	// The input box refuses a file over the limit before it is stored.
	'too-large': null,
	unavailable: messages.attachmentUnreached,
	unreadable: messages.attachmentUnreadable,
};

/**
 * Takes a file for the next message by storing it on the Agent's computer, where the message names
 * it by its path, as the Agent reads any file; `agent` names the Agent in why it was not.
 */
export function conversationAttach(
	intl: IntlShape,
	agent: () => string,
	store: LiveFileStore,
): ConversationActions['attach'] {
	return async (file, progress) => {
		const stored = await store(file, progress);
		if (stored.kind === 'failed') {
			const reason = REASONS[stored.reason];
			return {
				kind: 'failed',
				reason: reason === null ? null : intl.formatMessage(reason, { agent: agent() }),
			};
		}
		return {
			attachment: {
				bytes: file.size,
				id: stored.path,
				kind: file.type.startsWith('image/') ? 'image' : 'file',
				name: file.name,
				path: stored.path,
			},
			kind: 'done',
		};
	};
}
