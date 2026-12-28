import type { ConversationTurn } from '../agent-conversation-model';
import type { ReadConversation } from './read-conversation';

/** The id of a turn a message started, which tells where the message's line starts in the record. */
const STARTED_AT = /^t(\d+)$/u;

/** The last turn a message started, which a reading can start from again, and where that starts. */
interface LastTurn {
	readonly index: number;
	readonly start: number;
	readonly turn: ConversationTurn;
}

function lastTurn({ conversation: { entries } }: ReadConversation): LastTurn | null {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const turn = entries[index];
		if (turn?.kind !== 'turn' || turn.prompt === null) continue;
		const start = STARTED_AT.exec(turn.id)?.[1];
		if (start !== undefined) return { index, start: Number(start), turn };
	}
	return null;
}

/** Where the last turn that a message started begins in the record; null where nothing tells. */
export function lastTurnStart(read: ReadConversation): number | null {
	return lastTurn(read)?.start ?? null;
}

/**
 * `earlier` as it goes on: with `end`, read from where its last turn starts, in the place of that turn
 * and what followed it. Null where `end` does not start with the same message there, as where the
 * record is not the one `earlier` was read from any more. What the turns before started in the
 * background stands as it did, since only the whole record tells what became of it.
 */
export function readOn(earlier: ReadConversation, end: ReadConversation): ReadConversation | null {
	const last = lastTurn(earlier);
	const [again] = end.conversation.entries;
	if (last === null || again?.kind !== 'turn' || again.id !== last.turn.id) return null;
	const said = (turn: ConversationTurn): string => JSON.stringify(turn.prompt?.text);
	if (said(again) !== said(last.turn)) return null;
	const { conversation: before, digests } = earlier;
	const { conversation: after } = end;
	const replaced = new Set(
		before.entries
			.slice(last.index)
			.flatMap((entry) => (entry.kind === 'turn' ? entry.items.map(({ id }) => id) : [])),
	);
	const going = before.background.filter(
		({ id, stepId }) =>
			(stepId === null || !replaced.has(stepId)) &&
			!after.background.some((task) => task.id === id),
	);
	return {
		...end,
		conversation: {
			...after,
			background: [...going, ...after.background],
			context: after.context ?? before.context,
			entries: [...before.entries.slice(0, last.index), ...after.entries],
			parent: before.parent ?? after.parent,
			pullRequest: after.pullRequest ?? before.pullRequest,
			title: before.title ?? after.title,
			truncatedStart: before.truncatedStart,
		},
		digests: [...digests.slice(0, last.index), ...end.digests],
		unread: earlier.unread,
	};
}
