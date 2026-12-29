import {
	agentConversationComposerMessages,
	agentConversationMessages,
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
import { agentAway, agentOutOfReach, textAtHand } from '../../../../agent-conversation-policy';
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
	/** What the Agent answered with at once, or what the command printed, for a turn that was one. */
	readonly answer: string | null;
	/** Whether it is a command the person ran in their own shell, and so no turn of the Agent's. */
	readonly shell: boolean;
}

/** The first words of a text, as a screen reader announces them. */
function spoken(text: ConversationText): string {
	return textAtHand(text).trim().slice(0, SPOKEN_WORDS);
}

/** A turn that only started, or has yet to. */
const STARTED: TurnStanding = { answer: null, ended: false, error: null, shell: false };

function standingOf({ ending, items, prompt }: ConversationTurn): TurnStanding {
	const shell = prompt?.via === 'shell';
	const ended = ending !== null && !(shell && (prompt.running || prompt.sending !== null));
	const last = items.at(-1);
	const error = ended && last?.kind === 'error' ? last : null;
	const output = shell || prompt?.via === 'command' ? prompt.output : null;
	return { answer: output === null ? null : spoken(output), ended, error, shell };
}

/**
 * What a screen reader announces of the conversation as it goes on: that a turn ended, the error
 * that ended it, what the Agent answered a command of its own with, or what one the person ran in
 * their own shell printed, but not the text the Agent writes; and that the Agent exited, starts again
 * or is out of reach, as `state` says. What the conversation held when it first showed is not news,
 * nor is a turn that is the last one again as the person went back. That something new waits for them
 * is the requests' own to announce.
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
			text = now.answer;
			if (now.shell) {
				if (text === '') text = intl.formatMessage(agentConversationMessages.noOutput);
			} else text ??= intl.formatMessage(agentConversationNavigationMessages.announceTurnEnded);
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
		if (agentOutOfReach(state)) {
			const { disabledDisconnected, disabledEnded, startStarting } =
				agentConversationComposerMessages;
			let said = startStarting;
			if (state === 'ended') said = disabledEnded;
			else if (state === 'disconnected') said = disabledDisconnected;
			say(intl.formatMessage(said, { agent }));
		} else if (agentOutOfReach(before)) {
			// It is back, and what was said of that would go on standing where a screen reader reads on.
			say('');
		}
	}, [agent, intl, state]);
	return announcement;
}
