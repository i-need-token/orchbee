import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { ConversationContentReference } from '../../../../agent-conversation-model';
import type { ConversationContents, ConversationContentState } from '../../../ConversationContents';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const IDLE: ConversationContentState = { kind: 'idle' };

/**
 * What a reference names among `contents`, read once something that shows it does and kept for what
 * shows it again; idle for no reference, which reads nothing.
 */
export function useContent(
	contents: ConversationContents,
	reference: ConversationContentReference | null,
): ConversationContentState {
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
		if (token !== null) contents.load({ token });
	}, [contents, token]);
	return content;
}
