import { useMemo, useSyncExternalStore } from 'react';

import type { ConversationText } from '../../../../../../../../agent-conversation-model';
import { useConversationView } from '../../../../../contexts/conversation-view-context';

/** How many of the texts a card shows are still to come from their source, which makes it longer. */
export function useTextsToRead(texts: readonly (ConversationText | null)[]): number {
	const { contents } = useConversationView();
	const tokens = useMemo(
		() => texts.flatMap((text) => (text?.kind === 'deferred' ? [text.reference.token] : [])),
		[texts],
	);
	const subscribe = useMemo(
		() =>
			(listener: () => void): (() => void) => {
				const leaves = tokens.map((token) => contents.subscribe(token, listener));
				return () => {
					for (const leave of leaves) leave();
				};
			},
		[contents, tokens],
	);
	return useSyncExternalStore(
		subscribe,
		() =>
			tokens.filter((token) => {
				const { kind } = contents.state(token);
				return kind === 'idle' || kind === 'loading';
			}).length,
	);
}
