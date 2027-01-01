import type { ConversationError, ConversationTurn } from '../agent-conversation-model';
import { antigravityError } from '../agent-transcripts';

/** The error that the Agent's screen says, in its `words`, ended `turn`, as the last item of that. */
export function turnError(
	words: string,
	{ id, items, startedAt }: Pick<ConversationTurn, 'id' | 'items' | 'startedAt'>,
): ConversationError {
	const { cause, resetsAfter, words: text } = antigravityError(words);
	const at = items.at(-1)?.time ?? startedAt;
	return {
		cause,
		id: `${id}.ended`,
		kind: 'error',
		resetsAt: at === null || resetsAfter === null ? null : at + resetsAfter,
		text: { kind: 'inline', text },
		time: null,
	};
}
