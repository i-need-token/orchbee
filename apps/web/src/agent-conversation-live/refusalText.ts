import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { LiveInterfaceRefusal } from './live-interface-contract';

const messages = agentConversationComposerMessages;

const REFUSALS: Readonly<Record<LiveInterfaceRefusal, MessageDescriptor>> = {
	'agent-gone': messages.refusedAgentGone,
	busy: messages.refusedBusy,
	'draft-present': messages.refusedDraftPresent,
	'no-effect': messages.refusedNoEffect,
	'not-delivered': messages.refusedNotDelivered,
	'person-typed': messages.refusedPersonTyped,
	'state-changed': messages.refusedStateChanged,
	'terminal-changed': messages.refusedTerminalChanged,
	'too-long': messages.refusedTooLong,
	'turn-running': messages.refusedTurnRunning,
	unavailable: messages.refusedUnreachable,
	'unknown-command': messages.refusedUnknownCommand,
	'unknown-screen': messages.refusedUnknownScreen,
	unsendable: messages.refusedUnsendable,
	unsupported: messages.refusedUnsupported,
};

/**
 * Why Orchbee did not do what the person asked of the Agent's screen, in their words, which name the
 * Agent as `agent`, the name the product gives it.
 */
export function refusalText(intl: IntlShape, reason: LiveInterfaceRefusal, agent: string): string {
	return intl.formatMessage(REFUSALS[reason], { agent });
}
