import { describe, expect, it, vi } from 'vitest';

import type { AgentConversation } from '../../agent-conversation-model';
import type { TranscriptClientShare } from '../../agent-transcripts';
import type {
	LiveConversation,
	LiveConversationFeed,
	LiveKeptCommand,
	LiveKeptConversation,
} from '../agent-conversation-live-contract';
import type { LiveInterfaceAct, LiveInterfaceReading } from '../live-interface-contract';
import { NOTHING_REMEMBERED } from '../nothing-remembered';
import { RecordConversation } from '../RecordConversation';
import { record, shownMessages } from './live-record-harness';
import { confirmation, CONFIRMED, inputBox, reply } from './live-screen-harness';
import { outgoing, settle } from './live-terminal-harness';

const ALL = { end: Number.POSITIVE_INFINITY, most: Number.POSITIVE_INFINITY };
const FILE = {
	read: () => Promise.resolve(new Uint8Array(0)),
	readPart: () => Promise.resolve(null),
};

/** The conversation of an Agent, as one Panel after the other shows it. */
function agent() {
	const act = vi.fn<LiveInterfaceAct>(() => Promise.resolve(reply(CONFIRMED)));
	let hears: Parameters<TranscriptClientShare['live']>[2] | null = null;
	const nothing = (): undefined => undefined;
	const share = (): TranscriptClientShare => ({
		dispose: nothing,
		live: (_source, _context, listener) => {
			hears = listener;
			return { bytes: nothing, cancel: nothing, tail: nothing };
		},
		readContent: () => Promise.resolve({ kind: 'unreadable' }),
	});
	let commands: readonly LiveKeptCommand[] = [];
	/** Shows it, going on from what the Panel before `kept` of it. */
	const show = (kept: LiveKeptConversation | null): LiveConversation =>
		new RecordConversation({
			...NOTHING_REMEMBERED,
			act,
			activity: 'idle',
			commands,
			context: { id: 'conversation', workspace: null },
			kept,
			noteCommands: (ran) => {
				commands = ran;
			},
			reader: { dispose: nothing, share, start: nothing },
			source: 'antigravity',
			subagents: null,
			takes: { commands: false, controlC: false, trust: false },
		});
	/** Has the window read what the record and the Agent's screen hold now. */
	const reads = (
		shown: LiveConversation,
		conversation: AgentConversation,
		screen: LiveInterfaceReading,
	): void => {
		const size = conversation.entries.length;
		shown.update('conversation', { agentStartedAt: null, endsAt: null, file: FILE, size });
		const digests = conversation.entries.map(({ id }) => id);
		hears?.conversation({ conversation, digests, endsAt: null, size }, 'final');
		shown.setInterface(screen);
	};
	return { act, reads, show };
}

function feedOf(conversation: LiveConversation): LiveConversationFeed {
	const reading = conversation.getSnapshot();
	if (reading.kind !== 'shown') throw new Error(`The conversation is ${reading.kind}.`);
	return reading.feed;
}

/** Allows what the feed's card asks about. */
function allow({ current, terminal }: LiveConversationFeed) {
	const requestId = current().pending[0]?.id ?? 'none';
	const answer = { answers: [], command: null, note: null, optionId: '1', requestId };
	return terminal?.answer(answer);
}

describe('a conversation that shows again', () => {
	it('shows a message once that failed, or was on its way, as it closed, whatever its record has by now', async () => {
		const failed = inputBox({ ended: { kind: 'failed', step: null, text: 'No way through.' } });
		for (const kept of [true, false]) {
			for (const [then, later] of [
				[failed, ['one', 'two']],
				[failed, ['one', 'typed there', 'two']],
				[inputBox({ busy: true }), ['one', 'two']],
				[failed, ['one']],
				[inputBox({ busy: true }), ['one']],
				[inputBox({ busy: true }), ['one', 'typed there']],
			] as const) {
				const { reads, show } = agent();
				const first = show(null);
				reads(first, record(['one']), inputBox());
				await feedOf(first).terminal?.send(outgoing('two'));
				first.setInterface(then);
				const left = kept ? first.kept(ALL, null) : null;
				first.dispose();

				const again = show(left);
				reads(again, record(later), failed);
				const messages = shownMessages(feedOf(again).current().conversation);
				expect([...messages].sort()).toEqual([...new Set([...later, 'two'])].sort());
				again.dispose();
			}
		}
	});

	it('shows at once as it was left, and goes on in place with what came since', () => {
		const { reads, show } = agent();
		const first = show(null);
		expect(first.getSnapshot().kind).toBe('opening');
		reads(first, record(['one', 'two']), inputBox({ draft: { text: 'typed there' } }));
		const left = feedOf(first).current();
		const kept = first.kept(ALL, null);
		first.dispose();

		const again = show(kept);
		const feed = feedOf(again);
		expect(feed.current().conversation).toEqual(left.conversation);
		reads(again, record(['one', 'two', 'three']), inputBox());
		expect(feedOf(again)).toBe(feed);
		expect(shownMessages(feed.current().conversation)).toEqual(['one', 'two', 'three']);
		again.dispose();
	});

	it('answers what stood there only once the screen is read again, and only where it still asks', async () => {
		const { act, reads, show } = agent();
		const first = show(null);
		reads(first, record(['one']), confirmation('make'));
		const kept = first.kept(ALL, null);
		first.dispose();

		const still = show(kept);
		expect(feedOf(still).current().pending).toHaveLength(1);
		const allowed = allow(feedOf(still));
		await settle();
		expect(act).not.toHaveBeenCalled();
		reads(still, record(['one']), confirmation('make'));
		await expect(allowed).resolves.toEqual({ kind: 'done' });
		expect(act.mock.calls.map(([intent]) => intent)).toMatchObject([{ subject: ['make'] }]);
		still.dispose();

		act.mockClear();
		const other = show(kept);
		const refused = allow(feedOf(other));
		reads(other, record(['one']), confirmation('make clean'));
		await expect(refused).resolves.toMatchObject({ kind: 'refused' });
		expect(act).not.toHaveBeenCalled();
		other.dispose();
	});
});
