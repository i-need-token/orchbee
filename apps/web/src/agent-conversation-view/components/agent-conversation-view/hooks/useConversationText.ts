import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { ConversationText } from '../../../../agent-conversation-model';
import type { ConversationContentState } from '../../../ConversationContents';
import { useConversationView } from '../contexts/conversation-view-context';

/** A text as a row has it: all of it, still being read from its source, or not readable there. */
export type ConversationTextState =
	| { readonly kind: 'read'; readonly text: string }
	| { readonly kind: 'reading' }
	| { readonly kind: 'unreadable' };

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const IDLE: ConversationContentState = { kind: 'idle' };
const READING: ConversationTextState = { kind: 'reading' };

/**
 * All of a text a row shows, which the conversation holds or the view reads from its source once the
 * row shows; null for no text, which reads nothing.
 */
export function useConversationText(text: ConversationText | null): ConversationTextState | null {
	const { contents } = useConversationView();
	const reference = text?.kind === 'deferred' ? text.reference : null;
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
	const inline = text?.kind === 'inline' ? text.text : null;
	const held = useMemo(
		(): ConversationTextState | null => (inline === null ? null : { kind: 'read', text: inline }),
		[inline],
	);
	if (text === null) return null;
	if (held !== null) return held;
	return content.kind === 'idle' || content.kind === 'loading' ? READING : content;
}
