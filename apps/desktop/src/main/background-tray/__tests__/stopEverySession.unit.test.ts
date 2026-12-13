import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DesktopSessionStopResult } from '../DesktopSessionStop';
import { stopEverySession, type DesktopListedSessionStop } from '../stopEverySession';

function listed(
	label: string,
	answer: DesktopListedSessionStop['answer'],
): DesktopListedSessionStop {
	return { answer, label };
}

const done = Promise.resolve({ outcome: 'done', reason: null } as const);

function unusedPage(): Promise<DesktopSessionStopResult> {
	throw new Error('The page was asked although the Sessions could be reached');
}

describe('stopEverySession', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('has stopped only once every stop completed, and a Session already gone needs none', async () => {
		const gone = Promise.resolve({ outcome: 'refused', reason: 'not-found' } as const);
		await expect(
			stopEverySession(() => [listed('Default', done), listed('Review', gone)], unusedPage),
		).resolves.toEqual({ kind: 'stopped' });
	});

	it('names each Session that did not stop, and one that never answers is unconfirmed', async () => {
		vi.useFakeTimers();
		const failed = Promise.resolve({ outcome: 'failed', reason: 'stop-failed' } as const);
		const result = stopEverySession(
			() => [
				listed('Default', done),
				listed('Review', failed),
				listed('Build', new Promise(() => undefined)),
			],
			unusedPage,
		);
		await vi.runAllTimersAsync();
		await expect(result).resolves.toEqual({
			failures: [
				{ reason: 'stop-failed', session: 'Review' },
				{ reason: 'unconfirmed', session: 'Build' },
			],
			kind: 'failed',
		});
	});

	it('stops the window’s Session through its page where the Sessions cannot be reached', async () => {
		const page = vi.fn<() => Promise<DesktopSessionStopResult>>(() =>
			Promise.resolve({ kind: 'failed', reason: 'not-sent', stopId: 'a' }),
		);
		await expect(stopEverySession(() => undefined, page)).resolves.toEqual({
			failures: [{ reason: 'not-sent', session: null }],
			kind: 'failed',
		});
		expect(page).toHaveBeenCalledOnce();
	});
});
