import { describe, expect, it } from 'vitest';

import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
} from '../../agent-conversation-model';
import { LiveRecordFeed } from '../LiveRecordFeed';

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
	const conversation: AgentConversation = {
		background: [
			task('old command', 'command', 11),
			task('old schedule', 'schedule', 12),
			task('untimed', 'command', null),
			task('new command', 'command', 21),
		],
		entries: [],
		id: 'conversation',
		parent: null,
		pullRequest: null,
		source,
		title: null,
		truncatedStart: false,
		workspace: null,
	};
	const feed = new LiveRecordFeed(conversation, 0, 'idle', null);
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
