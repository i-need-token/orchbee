import type {
	AgentConversation,
	ConversationEntry,
	ConversationSideQuestion,
} from '../agent-conversation-model';

/** A message that asks the Agent a question on the side: `/btw`, then the question. */
const SIDE_QUESTION = /^\/btw\s+(\S[\s\S]*)$/u;

/**
 * The question a message asks the Agent on the side, as `/btw what time is it?` asks one, which the
 * Agent answers apart from its conversation; null for any other message.
 */
export function sideQuestionIn(text: string): string | null {
	return SIDE_QUESTION.exec(text.trim())?.[1] ?? null;
}

function compaction(entry: ConversationEntry | undefined): boolean {
	return entry?.kind === 'separator' && entry.separator === 'compaction';
}

function continued(entry: ConversationEntry | undefined): boolean {
	return entry?.kind === 'turn' && entry.continued;
}

/**
 * The last of the entries that hold the turn at `at`: past the line of a compaction that cut it in
 * two, its rest, which carries it on as a turn of its own.
 */
function turnEnd(entries: readonly ConversationEntry[], at: number): number {
	let end = at;
	for (;;) {
		if (compaction(entries[end]) && continued(entries[end + 1])) end += 1;
		else if (compaction(entries[end + 1]) && continued(entries[end + 2])) end += 2;
		else return end;
	}
}

/**
 * Where each side question shows among the conversation's entries, by the id of the entry it shows
 * after, or null for before them all: after the turn it was asked in, or after the line of a rewind
 * that took that turn back, and past the rest of a turn a compaction cut in two, so that a turn is
 * never split. One whose entry is gone shows after the last entry, or before them all while the start
 * of the conversation, which holds it, is still to read. Each entry's side questions keep the order
 * they were asked in.
 */
export function sideQuestionPlaces(
	{ entries, truncatedStart }: Pick<AgentConversation, 'entries' | 'truncatedStart'>,
	questions: readonly ConversationSideQuestion[],
): ReadonlyMap<string | null, readonly ConversationSideQuestion[]> {
	const places = new Map<string | null, ConversationSideQuestion[]>();
	if (questions.length === 0) return places;
	const at = new Map<string, number>();
	entries.forEach((entry, index) => {
		at.set(entry.id, index);
		if (entry.kind === 'separator') for (const turn of entry.turns) at.set(turn.id, index);
	});
	for (const asked of questions) {
		let place: string | null = null;
		const after = asked.after === null ? undefined : at.get(asked.after);
		if (after !== undefined || (asked.after !== null && !truncatedStart)) {
			place = entries[turnEnd(entries, after ?? entries.length - 1)]?.id ?? null;
		}
		const shown = places.get(place);
		if (shown === undefined) places.set(place, [asked]);
		else shown.push(asked);
	}
	return places;
}
