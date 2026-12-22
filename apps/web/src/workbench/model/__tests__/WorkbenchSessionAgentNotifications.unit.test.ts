import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkbenchAgentState } from '../../types/workbench-agent-observation';
import type {
	WorkbenchSessionAgent,
	WorkbenchSessionRow,
	WorkbenchSessionsSnapshot,
} from '../../types/workbench-sessions';
import {
	WorkbenchSessionAgentNotifications,
	type WorkbenchSessionAgentCandidate,
} from '../WorkbenchSessionAgentNotifications';

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

function agent(state: WorkbenchAgentState, sequence: number): WorkbenchSessionAgent {
	return {
		agent: 'claude',
		child: null,
		completion: 'none',
		generation: '1'.repeat(32),
		hostEpoch: '2'.repeat(32),
		hostTerminalId: '3'.repeat(32),
		label: 'cmd',
		panel: 1,
		presentationId: 'presentation',
		sequence: String(sequence),
		state,
		tab: 'Login',
		workspace: 'Blog',
	};
}

function row(name: string, agents: readonly WorkbenchSessionAgent[]): WorkbenchSessionRow {
	return {
		agents,
		interrupted: false,
		label: null,
		machines: null,
		name,
		state: 'running',
		terminals: agents.length,
	};
}

/** `default` and `work`, each with one Agent in `states`, while the window shows `current`. */
function snapshot(
	current: string,
	states: Readonly<Record<'default' | 'work', readonly [WorkbenchAgentState, number]>>,
): WorkbenchSessionsSnapshot {
	return {
		current,
		sessions: [row('default', [agent(...states.default)]), row('work', [agent(...states.work)])],
	};
}

describe('Agent notifications of the Sessions in the background', () => {
	it('notifies a Session in the background, never the one the window shows, and a switch raises nothing', () => {
		const delivered: WorkbenchSessionAgentCandidate[] = [];
		const notifications = new WorkbenchSessionAgentNotifications((candidate) =>
			delivered.push(candidate),
		);
		notifications.observe(snapshot('default', { default: ['working', 1], work: ['working', 1] }));
		notifications.observe(snapshot('default', { default: ['blocked', 2], work: ['blocked', 2] }));
		vi.advanceTimersByTime(1000);
		expect(delivered.map(({ kind, session }) => [kind, session.name])).toEqual([
			['request', 'work'],
		]);

		// The window now shows `work`: `default` comes into the background as a fresh baseline.
		notifications.observe(snapshot('work', { default: ['blocked', 2], work: ['working', 3] }));
		notifications.observe(snapshot('work', { default: ['blocked', 2], work: ['blocked', 4] }));
		vi.advanceTimersByTime(1000);
		expect(delivered).toHaveLength(1);
	});
});
