import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState } from 'react';

import type {
	AgentConversation,
	ConversationError,
	ConversationText,
	ConversationTurn,
} from '../../../../agent-conversation-model';
import { textAtHand } from '../../../../agent-conversation-policy';
import { errorSummary, toldByWords } from '../utils/error-summary';

/** How long the words of an error or a command's answer run in what a screen reader announces. */
const SPOKEN_WORDS = 200;

/** What a screen reader announces, and a serial that changes each time, so the same words repeat. */
export interface ConversationAnnouncement {
	readonly text: string;
	readonly serial: number;
}

/** The last turn of a conversation, as far as what is announced of it. */
interface LastTurn {
	readonly id: string;
	readonly ended: boolean;
	/** The error it ended with; null for none, as while the Agent tries again after one. */
	readonly error: ConversationError | null;
	/** What the Agent answered with at once, for a turn that was a command of its own. */
	readonly answer: string | null;
}

/** The first words of a text, as a screen reader announces them. */
function spoken(text: ConversationText): string {
	return textAtHand(text).trim().slice(0, SPOKEN_WORDS);
}

function lastTurnOf(conversation: AgentConversation): LastTurn | null {
	let turn: ConversationTurn | undefined;
	for (let index = conversation.entries.length - 1; index >= 0 && turn === undefined; index -= 1) {
		const entry = conversation.entries[index];
		if (entry?.kind === 'turn') turn = entry;
	}
	if (turn === undefined) return null;
	const ended = turn.ending !== null;
	const last = turn.items.at(-1);
	const error = ended && last?.kind === 'error' ? last : null;
	const output = turn.prompt?.via === 'command' ? turn.prompt.output : null;
	return { answer: output === null ? null : spoken(output), ended, error, id: turn.id };
}

/**
 * What a screen reader announces of the conversation as it goes on: that a turn ended, the error
 * that ended it, or what the Agent answered a command of its own with, but not the text the Agent
 * writes. What the conversation held when it first showed is not news. That something new waits for
 * the person is the requests' own to announce.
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
		const before =
			last?.id === now.id ? last : { answer: null, ended: false, error: null, id: now.id };
		let text: string | null = null;
		if (now.error !== null && now.error.id !== before.error?.id) {
			const { cause, text: words } = now.error;
			text = toldByWords(cause)
				? intl.formatMessage(agentConversationNavigationMessages.announceError, {
						text: spoken(words),
					})
				: errorSummary(intl, cause);
		} else if (now.ended && !before.ended) {
			text =
				now.answer ?? intl.formatMessage(agentConversationNavigationMessages.announceTurnEnded);
		}
		if (text !== null) {
			const said = text;
			setAnnouncement((previous) => ({ serial: previous.serial + 1, text: said }));
		}
	}, [conversation, intl]);
	return announcement;
}
