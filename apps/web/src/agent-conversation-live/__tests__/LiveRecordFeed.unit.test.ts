import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
} from '../../agent-conversation-model';
import type { LiveInterfaceReading } from '../agent-conversation-live-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';

function conversationWith(
	source: AgentConversationSource,
	background: readonly BackgroundTask[],
): AgentConversation {
	return {
		background,
		entries: [],
		id: 'conversation',
		parent: null,
		pullRequest: null,
		source,
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}

/** Antigravity CLI's input box, with a turn under way or not. */
function inputBox(busy: boolean): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: { busy, kind: 'main', mode: null, model: null, models: null, subagent: null },
	};
}

function task(id: string, kind: BackgroundTask['kind'], startedAt: number | null): BackgroundTask {
	return {
		canStop: false,
		conversation: null,
		endsAt: null,
		id,
		kind,
		nextFireAt: null,
		startedAt,
		state: kind === 'schedule' ? 'waiting' : 'running',
		stepId: null,
		title: id,
	};
}

/** What an Agent started at 10 and started again at 20 shows in the background, by the record of both runs. */
function shown(source: AgentConversationSource, agentStartedAt: number | null): readonly string[] {
	const conversation = conversationWith(source, [
		task('old command', 'command', 11),
		task('old schedule', 'schedule', 12),
		task('untimed', 'command', null),
		task('new command', 'command', 21),
	]);
	const feed = new LiveRecordFeed(conversation, 0, 'idle', null, { commands: false, trust: false });
	feed.setAgentStart(agentStartedAt);
	return feed.current().background.map(({ id }) => id);
}

describe('what a live conversation shows in the background', () => {
	it('drops what an earlier run of the Agent left going on, but the schedules Claude Code takes over', () => {
		expect(shown('antigravity', 20)).toEqual(['untimed', 'new command']);
		expect(shown('claude-code', 20)).toEqual(['old schedule', 'untimed', 'new command']);
		expect(shown('antigravity', null)).toHaveLength(4);
	});
});

describe('what a live conversation says the Agent does', () => {
	it('takes it from the Agent’s screen, and from the Session while that does not say', () => {
		const feed = new LiveRecordFeed(
			conversationWith('antigravity', []),
			0,
			'working',
			() => Promise.resolve({ kind: 'confirmed' }),
			{ commands: false, trust: false },
		);
		const state = () => feed.current().activity?.state;
		expect(state()).toBe('working');

		// A command left running in the background has the Session see it at work.
		feed.setInterface(inputBox(false));
		expect(state()).toBe('idle');

		feed.setInterface({ kind: 'unknown' });
		expect(state()).toBe('idle');
		feed.setActivity('waiting');
		expect(state()).toBe('waiting');

		feed.setInterface(inputBox(true));
		expect(state()).toBe('working');
		feed.setInterface({ kind: 'none' });
		expect(state()).toBe('waiting');
	});
});
