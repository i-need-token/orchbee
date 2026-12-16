import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState } from 'react';

import type { AgentConversation, ConversationTurn } from '../../../../agent-conversation-model';
import { textAtHand } from '../../../../agent-conversation-policy';

/** How long an error's words run in what a screen reader announces of it. */
const ERROR_WORDS = 200;

/** What a screen reader announces, and a serial that changes each time, so the same words repeat. */
export interface ConversationAnnouncement {
	readonly text: string;
	readonly serial: number;
}

/** The last turn of a conversation, as far as what is announced of it. */
interface LastTurn {
	readonly id: string;
	readonly ended: boolean;
	readonly errors: readonly string[];
}

function lastTurnOf(conversation: AgentConversation): LastTurn | null {
	let turn: ConversationTurn | undefined;
	for (let index = conversation.entries.length - 1; index >= 0 && turn === undefined; index -= 1) {
		const entry = conversation.entries[index];
		if (entry?.kind === 'turn') turn = entry;
	}
	if (turn === undefined) return null;
	const errors: string[] = [];
	for (const item of turn.items) {
		if (item.kind === 'error') errors.push(textAtHand(item.text).trim().slice(0, ERROR_WORDS));
	}
	return { ended: turn.ending !== null, errors, id: turn.id };
}

/**
 * What a screen reader announces of the conversation as it goes on: that a turn ended, and an error
 * as it comes, but not the text the Agent writes. What the conversation held when it first showed
 * is not news. That something new waits for the person is the requests' own to announce.
 */
export function useConversationAnnouncement(
	conversation: AgentConversation,
): ConversationAnnouncement {
	const intl = useOrchbeeIntl();
	const known = useRef<LastTurn | null | undefined>(undefined);
	const [announcement, setAnnouncement] = useState<ConversationAnnouncement>({
		serial: 0,
		text: '',
	});
	useEffect(() => {
		const last = known.current;
		const now = lastTurnOf(conversation);
		known.current = now;
		if (last === undefined || now === null) return;
		// A turn that started since is news from its start.
		const before = last?.id === now.id ? last : { ended: false, errors: [], id: now.id };
		const error = now.errors.length > before.errors.length ? now.errors.at(-1) : undefined;
		let text: string | null = null;
		if (error !== undefined) {
			text = intl.formatMessage(agentConversationNavigationMessages.announceError, { text: error });
		} else if (now.ended && !before.ended) {
			text = intl.formatMessage(agentConversationNavigationMessages.announceTurnEnded);
		}
		if (text !== null) {
			const said = text;
			setAnnouncement((previous) => ({ serial: previous.serial + 1, text: said }));
		}
	}, [conversation, intl]);
	return announcement;
}
