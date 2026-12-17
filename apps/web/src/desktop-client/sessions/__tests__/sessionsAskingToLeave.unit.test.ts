import { describe, expect, it, vi } from 'vitest';

import type { WorkbenchSessionChangeAnswer, WorkbenchSessions } from '../../../workbench';
import { sessionsAskingToLeave } from '../sessionsAskingToLeave';

const DONE: WorkbenchSessionChangeAnswer = { outcome: 'done', reason: null };

/**
 * This computer's Sessions with `work` in the window, where `proceed` answers the question and the
 * pages `asking` ask before they are left.
 */
function createSessions(proceed: boolean, asking: readonly string[] = []) {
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
	const sessions = sessionsAskingToLeave(current, {
		ask: ({ pages, work }) => {
			order.push(['ask', ...pages, ...(work ? [] : ['alone'])].join(' '));
			return Promise.resolve(proceed);
		},
		leavePages: () => Promise.resolve(asking),
		stay: () => order.push('stay'),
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
		// The pages the switch's leave check unloaded load again.
		await vi.waitFor(() => expect(order).toEqual(['ask', 'ask', 'stay']));
		// Another Session holds none of the window's edits.
		await sessions.change({ kind: 'stop', name: 'other' });
		sessions.switchTo('work');
		expect(order).toEqual(['ask', 'ask', 'stay', 'stop other', 'switch work']);
	});

	it('asks once for a deletion and the switch that follows it', async () => {
		const { order, sessions } = createSessions(true);
		await sessions.change({ kind: 'delete', name: 'work' });
		sessions.switchTo('default');
		await vi.waitFor(() => expect(order).toEqual(['ask', 'delete work', 'switch default']));
	});

	it('asks about the pages that ask before they are left, alone once the Session was left', async () => {
		const { order, sessions } = createSessions(true, ['mail']);
		sessions.switchTo('other');
		await vi.waitFor(() => expect(order).toEqual(['ask mail', 'switch other']));
		await sessions.change({ kind: 'stop', name: 'work' });
		sessions.switchTo('default');
		await vi.waitFor(() =>
			expect(order).toEqual([
				'ask mail',
				'switch other',
				'ask',
				'stop work',
				'ask mail alone',
				'switch default',
			]),
		);
	});
});
