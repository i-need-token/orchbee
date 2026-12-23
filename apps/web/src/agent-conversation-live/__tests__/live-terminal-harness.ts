import type { ConversationOutgoingMessage } from '../../agent-conversation-view';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceQueued,
	LiveInterfaceReply,
} from '../live-interface-contract';
import { LiveDriver } from '../LiveDriver';
import { reply } from './live-screen-harness';

export function outgoing(
	text: string,
	mode: ConversationOutgoingMessage['mode'] = null,
): ConversationOutgoingMessage {
	return { attachments: [], localId: `local-${text}`, mode, text };
}

/** Lets the terminal go on from what it was answered before the test looks again. */
export async function settle(): Promise<void> {
	for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
}

/** A Session that answers each intent when the test says. */
export function session(): {
	readonly asked: LiveInterfaceIntent[];
	/** Answers the first intent not answered yet, which took `displaced` out of the Agent's box and queue. */
	readonly answer: (outcome: LiveInterfaceOutcome, displaced?: readonly string[]) => Promise<void>;
	/** The texts that came back to the person, in order. */
	readonly back: () => readonly string[];
	readonly driver: LiveDriver;
} {
	const asked: LiveInterfaceIntent[] = [];
	const waiting: ((reply: LiveInterfaceReply) => void)[] = [];
	const nothing = (): void => undefined;
	const driver = new LiveDriver(
		(intent) => {
			asked.push(intent);
			return new Promise((resolve) => waiting.push(resolve));
		},
		{ changed: nothing, handBack: nothing, settled: nothing },
	);
	return {
		answer: async (outcome, displaced) => {
			waiting.shift()?.(reply(outcome, displaced));
			await settle();
		},
		asked,
		back: () => driver.handedBack().map(({ text }) => text),
		driver,
	};
}

/** A message that waits in the Agent's queue, drawn whole. */
export function waits(text: string): LiveInterfaceQueued {
	return { cut: false, sending: false, text };
}
