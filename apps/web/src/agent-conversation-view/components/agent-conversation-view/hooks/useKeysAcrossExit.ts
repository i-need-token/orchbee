import { useEffect, useRef, type RefObject } from 'react';

import type { ConversationActivity } from '../../../../agent-conversation-model';
import { agentAway } from '../../../../agent-conversation-policy';
import { giveListKeys } from '../utils/giveListKeys';

/**
 * Keeps the keys in the conversation where they would fall out of it, as the Agent exits, starts
 * again and runs again: in the input box, which holds on to them while it takes no text, and takes
 * them from the button that starts the Agent as that goes. On a touch screen they leave the box as the
 * Agent exits, whose keyboard would cover the list, and go into the list as the button goes.
 */
export function useKeysAcrossExit(
	state: ConversationActivity['state'] | null,
	touch: boolean,
	list: RefObject<HTMLElement | null>,
	focusInput: () => boolean,
): void {
	const away = agentAway(state) ? state : null;
	const was = useRef(away);
	useEffect(() => {
		if (was.current === away) return;
		was.current = away;
		const { activeElement, body } = document;
		if (touch && away === 'ended') {
			if (activeElement instanceof HTMLTextAreaElement && activeElement.readOnly) {
				activeElement.blur();
			}
			return;
		}
		if (activeElement !== body || (!touch && focusInput())) return;
		giveListKeys(list.current);
	}, [away, focusInput, list, touch]);
}
