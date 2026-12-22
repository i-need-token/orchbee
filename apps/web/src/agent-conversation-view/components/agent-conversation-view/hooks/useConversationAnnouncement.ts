import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { useEffect, useRef, useState } from 'react';

import type {
	AgentConversation,
	ConversationActivity,
	ConversationError,
	ConversationText,
	ConversationTurn,
} from '../../../../agent-conversation-model';
import { agentAway, textAtHand } from '../../../../agent-conversation-policy';
import { agentName } from '../utils/agentName';
import { errorSummary, toldByWords } from '../utils/error-summary';

/** How long the words of an error or a command's answer run in what a screen reader announces. */
const SPOKEN_WORDS = 200;

/** What a screen reader announces, and a serial that changes each time, so the same words repeat. */
export interface ConversationAnnouncement {
	readonly text: string;
	readonly serial: number;
}

/** How a turn stands, as far as what is announced of it. */
interface TurnStanding {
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

/** A turn that only started, or has yet to. */
const STARTED: TurnStanding = { answer: null, ended: false, error: null };

function standingOf({ ending, items, prompt }: ConversationTurn): TurnStanding {
	const ended = ending !== null;
	const last = items.at(-1);
	const error = ended && last?.kind === 'error' ? last : null;
	const output = prompt?.via === 'command' ? prompt.output : null;
	return { answer: output === null ? null : spoken(output), ended, error };
}

/**
 * What a screen reader announces of the conversation as it goes on: that a turn ended, the error
 * that ended it, or what the Agent answered a command of its own with, but not the text the Agent
 * writes; and that the Agent exited or starts again, as `state` says. What the conversation held when
 * it first showed is not news, nor is a turn that is the last one again as the person went back. That
 * something new waits for them is the requests' own to announce.
 */
export function useConversationAnnouncement(
	conversation: AgentConversation,
	state: ConversationActivity['state'] | null,
): ConversationAnnouncement {
	const intl = useOrchbeeIntl();
	const agent = agentName(intl, conversation.source);
	/** The turns the conversation first showed with and each last one since, as they stood then. */
	const known = useRef<Map<string, TurnStanding> | null>(null);
	const [announcement, setAnnouncement] = useState<ConversationAnnouncement>({
		serial: 0,
		text: '',
	});
	useEffect(() => {
		const turns = conversation.entries.filter((entry) => entry.kind === 'turn');
		if (known.current === null) {
			known.current = new Map(turns.map((turn) => [turn.id, standingOf(turn)]));
			return;
		}
		const last = turns.at(-1);
		if (last === undefined) return;
		const now = standingOf(last);
		// A turn that started since is news from its start.
		const before = known.current.get(last.id) ?? STARTED;
		known.current.set(last.id, now);
		let text: string | null = null;
		if (now.error !== null && now.error.id !== before.error?.id) {
			const { cause, text: words } = now.error;
			text = toldByWords(cause)
				? intl.formatMessage(agentConversationNavigationMessages.announceError, {
						text: spoken(words),
					})
				: errorSummary(intl, cause);
		} else if (now.ended && !before.ended && !agentAway(state)) {
			text =
				now.answer ?? intl.formatMessage(agentConversationNavigationMessages.announceTurnEnded);
		}
		if (text !== null) {
			const said = text;
			setAnnouncement((previous) => ({ serial: previous.serial + 1, text: said }));
		}
	}, [conversation, intl, state]);
	const stood = useRef(state);
	// The Agent's exit says more than the end of the turn it exited in, which goes unsaid then.
	useEffect(() => {
		const before = stood.current;
		if (before === state) return;
		stood.current = state;
		const say = (text: string): void =>
			setAnnouncement((previous) => ({ serial: previous.serial + 1, text }));
		if (agentAway(state)) {
			const { disabledEnded, startStarting } = agentConversationComposerMessages;
			say(intl.formatMessage(state === 'ended' ? disabledEnded : startStarting, { agent }));
		} else if (agentAway(before)) {
			// It is back, and what was said of that would go on standing where a screen reader reads on.
			say('');
		}
	}, [agent, intl, state]);
	return announcement;
}
