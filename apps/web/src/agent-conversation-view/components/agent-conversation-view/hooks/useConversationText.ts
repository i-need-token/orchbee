import { useMemo } from 'react';

import type { ConversationText } from '../../../../agent-conversation-model';
import { useConversationContent } from './useConversationContent';

/** A text as a row has it: all of it, still being read from its source, or not readable there. */
export type ConversationTextState =
	| { readonly kind: 'read'; readonly text: string }
	| { readonly kind: 'reading' }
	| { readonly kind: 'unreadable' };

const READING: ConversationTextState = { kind: 'reading' };
const UNREADABLE: ConversationTextState = { kind: 'unreadable' };

/**
 * All of a text a row shows, which the conversation holds or the view reads from its source once the
 * row shows; null for no text, which reads nothing.
 */
export function useConversationText(text: ConversationText | null): ConversationTextState | null {
	const content = useConversationContent(text?.kind === 'deferred' ? text.reference : null);
	const inline = text?.kind === 'inline' ? text.text : null;
	const held = useMemo(
		(): ConversationTextState | null => (inline === null ? null : { kind: 'read', text: inline }),
		[inline],
	);
	if (text === null) return null;
	if (held !== null) return held;
	if (content.kind === 'idle' || content.kind === 'loading') return READING;
	return content.kind === 'read' ? content : UNREADABLE;
}
