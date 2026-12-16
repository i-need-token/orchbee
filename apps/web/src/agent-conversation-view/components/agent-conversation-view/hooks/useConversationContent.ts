import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { ConversationContentReference } from '../../../../agent-conversation-model';
import type { ConversationContentState } from '../../../ConversationContents';
import { useConversationView } from '../contexts/conversation-view-context';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const IDLE: ConversationContentState = { kind: 'idle' };

/**
 * What a reference names, which the view reads from its source once a row that shows it does and
 * keeps for the rows that show it again; idle for no reference, which reads nothing.
 */
export function useConversationContent(
	reference: ConversationContentReference | null,
): ConversationContentState {
	const { contents } = useConversationView();
	const token = reference?.token ?? null;
	const subscribe = useMemo(
		() =>
			token === null
				? NO_SUBSCRIPTION
				: (listener: () => void): (() => void) => contents.subscribe(token, listener),
		[contents, token],
	);
	const content = useSyncExternalStore(subscribe, () =>
		token === null ? IDLE : contents.state(token),
	);
	useEffect(() => {
		if (reference !== null) contents.load(reference);
	}, [contents, reference]);
	return content;
}
