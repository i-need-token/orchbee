import { asMessage, shellCommandIn } from '../agent-conversation-model';
import type { LiveInterfaceQueued } from './live-interface-contract';
import { withoutSpace } from './withoutSpace';

/** A message sent from the conversation, as one in the Agent's queue is told by it. */
interface QueueSender {
	readonly text: string;
	/** Its words without white space, a command's without the `!` before it, as the queue shows both. */
	readonly key: string;
	readonly kind: 'command' | 'message' | 'shell';
}

/** A message that waits in the Agent's queue, or a command for the person's own shell. */
export interface Waiting<Sent extends QueueSender> {
	/** The message sent from the conversation that it is; null for one that came another way. */
	readonly sent: Sent | null;
	/** Its words, as far as they are known, a command's after a `!`. */
	readonly text: string;
	/** Whether those are all of them, which the Agent draws only of a message of one short line. */
	readonly whole: boolean;
	/** Whether the Agent is taking it into the turn now. */
	readonly sending: boolean;
}

/** Whether the row of the Agent's queue stands for a message of the words `key`. */
function standsFor({ cut, text }: LiveInterfaceQueued, key: string): boolean {
	const row = withoutSpace(text);
	return cut ? key.startsWith(row) : key === row;
}

/** Which of `sent` each of `rows` stands for, taken one after another. */
function told<Sent extends QueueSender>(
	rows: readonly LiveInterfaceQueued[],
	sent: readonly Sent[],
): ReadonlyMap<LiveInterfaceQueued, Sent> {
	const left = [...sent];
	const own = new Map<LiveInterfaceQueued, Sent>();
	for (const row of rows) {
		const at = left.findIndex(({ key }) => standsFor(row, key));
		const [one] = at === -1 ? [] : left.splice(at, 1);
		if (one !== undefined) own.set(row, one);
	}
	return own;
}

/**
 * The rows of the Agent's queue with the messages of `sent` they stand for, in the queue's order. The
 * Agent puts commands for the person's own shell before the messages and draws both alike, so every
 * row before one of them is a command too. The last one sent is the last that waits, since those
 * before it, which may say the same, may have left the queue.
 */
export function waitingIn<Sent extends QueueSender>(
	rows: readonly LiveInterfaceQueued[],
	sent: readonly Sent[],
): readonly Waiting<Sent>[] {
	const commands = told([...rows].reverse(), sent.filter(({ kind }) => kind === 'shell').reverse());
	const messages = told(
		rows.filter((row) => !commands.has(row)).reverse(),
		sent.filter(({ kind }) => kind !== 'shell').reverse(),
	);
	const lastCommand = Math.max(...rows.map((row, index) => (commands.has(row) ? index : -1)));
	return rows.map((row, index) => {
		const own = commands.get(row) ?? messages.get(row) ?? null;
		return {
			sending: row.sending,
			sent: own,
			text: own?.text ?? (index < lastCommand ? `!${row.text}` : asMessage(row.text)),
			whole: own !== null || !row.cut,
		};
	});
}

/** The rows of the Agent's queue without those of `back`, the messages that came out of it. */
export function rowsWithout(
	rows: readonly LiveInterfaceQueued[],
	back: readonly { readonly text: string }[],
): readonly LiveInterfaceQueued[] {
	const left = back.map(({ text }) => withoutSpace(shellCommandIn(text) ?? text));
	return rows.filter((row) => {
		const at = left.findIndex((key) => standsFor(row, key));
		if (at !== -1) left.splice(at, 1);
		return at === -1;
	});
}

/**
 * The texts in which the messages of a queue may come back, the Agent joining them line by line, and
 * into one command where one is among them: all of them, or, where it took the first ones meanwhile,
 * those after them.
 */
export function joinedQueues(texts: readonly string[]): readonly string[] {
	return texts.map((_, from) => {
		const left = texts.slice(from);
		const lines = left.map((text) => shellCommandIn(text) ?? text).join('\n');
		return left.some((text) => shellCommandIn(text) !== null) ? `!${lines}` : lines;
	});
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
