import { describe, expect, it, vi } from 'vitest';

import type { WorkbenchSessionChangeAnswer, WorkbenchSessions } from '../../../workbench';
import { sessionsAskingToLeave } from '../sessionsAskingToLeave';

const DONE: WorkbenchSessionChangeAnswer = { outcome: 'done', reason: null };

/** This computer's Sessions with `work` in the window, where `proceed` answers the question. */
function createSessions(proceed: boolean) {
	const order: string[] = [];
	const current: WorkbenchSessions = {
		change: vi.fn<WorkbenchSessions['change']>((change) => {
			order.push(`${change.kind} ${change.name}`);
			return Promise.resolve(DONE);
		}),
		getSnapshot: () => ({ current: 'work', sessions: [] }),
		refresh: () => undefined,
		subscribe: () => () => undefined,
		switchTo: (name) => order.push(`switch ${name}`),
	};
	const sessions = sessionsAskingToLeave(current, () => {
		order.push('ask');
		return Promise.resolve(proceed);
	});
	return { order, sessions };
}

describe('sessionsAskingToLeave', () => {
	it('asks before the Session on screen is stopped or left, and a cancel changes nothing', async () => {
		const { order, sessions } = createSessions(false);
		expect(await sessions.change({ kind: 'stop', name: 'WORK' })).toEqual({
			outcome: 'cancelled',
			reason: null,
		});
		sessions.switchTo('other');
		await Promise.resolve();
		expect(order).toEqual(['ask', 'ask']);
		// Another Session holds none of the window's edits.
		await sessions.change({ kind: 'stop', name: 'other' });
		sessions.switchTo('work');
		expect(order).toEqual(['ask', 'ask', 'stop other', 'switch work']);
	});

	it('asks once for a deletion and the switch that follows it', async () => {
		const { order, sessions } = createSessions(true);
		await sessions.change({ kind: 'delete', name: 'work' });
		sessions.switchTo('default');
		expect(order).toEqual(['ask', 'delete work', 'switch default']);
	});
});
