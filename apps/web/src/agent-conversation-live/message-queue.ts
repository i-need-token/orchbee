import type { LiveInterfaceQueued } from './live-interface-contract';
import { withoutSpace } from './withoutSpace';

/** A message sent from the conversation, as one in the Agent's queue is told by it. */
interface QueueSender {
	readonly text: string;
}

/** A message that waits in the Agent's queue. */
export interface Waiting<Sent extends QueueSender> {
	/** The message sent from the conversation that it is; null for one that came another way. */
	readonly sent: Sent | null;
	/** Its words, as far as they are known. */
	readonly text: string;
	/** Whether those are all of them, which the Agent draws only of a message of one short line. */
	readonly whole: boolean;
	/** Whether the Agent is taking it into the turn now. */
	readonly sending: boolean;
}

/** Whether the row of the Agent's queue stands for a message of these words. */
function standsFor({ cut, text }: LiveInterfaceQueued, words: string): boolean {
	const row = withoutSpace(text);
	const whole = withoutSpace(words);
	return cut ? whole.startsWith(row) : whole === row;
}

/** The rows of the Agent's queue with the messages of `sent` they stand for, in the queue's order. */
export function waitingIn<Sent extends QueueSender>(
	rows: readonly LiveInterfaceQueued[],
	sent: readonly Sent[],
): readonly Waiting<Sent>[] {
	const left = [...sent];
	return rows.map((row) => {
		const at = left.findIndex(({ text }) => standsFor(row, text));
		const [own] = at === -1 ? [] : left.splice(at, 1);
		return {
			sending: row.sending,
			sent: own ?? null,
			text: own?.text ?? row.text,
			whole: own !== undefined || !row.cut,
		};
	});
}

/**
 * The texts in which the messages of a queue may come back, the Agent joining them line by line: all
 * of them, or, where it took the first ones meanwhile, those after them.
 */
export function joinedQueues(texts: readonly string[]): readonly string[] {
	return texts.map((_, from) => texts.slice(from).join('\n'));
}

/**
 * Which of `sent` stand one after another in `key`, a recorded message's words without white space, as
 * the Agent joins what waits in its queue, with what was typed elsewhere among it, into one message.
 */
export function joinedInto<Sent extends { readonly key: string }>(
	key: string,
	sent: readonly Sent[],
): readonly Sent[] {
	let from = 0;
	return sent.filter((one) => {
		const at = key.indexOf(one.key, from);
		if (at === -1) return false;
		from = at + one.key.length;
		return true;
	});
}

/** What came back out of the Agent's input box and queue. */
export interface CameBack {
	/** Which of the queue's messages, from this one on; null for none that is told. */
	readonly from: number | null;
	/** The texts that are no message of the queue, or not told for one. */
	readonly others: readonly string[];
}

/** Which of the messages `texts` of a queue the texts that came back hold. */
export function cameBack(texts: readonly string[], displaced: readonly string[]): CameBack {
	const joined = joinedQueues(texts).map(withoutSpace);
	for (const [at, text] of displaced.entries()) {
		const from = joined.indexOf(withoutSpace(text));
		if (from !== -1) return { from, others: displaced.filter((_, index) => index !== at) };
	}
	return { from: null, others: displaced };
}
