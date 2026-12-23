import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkbenchStarHintRecord } from '../../types/workbench-star-hint';
import { WorkbenchStarHintModel } from '../WorkbenchStarHintModel';

const MINUTE = 60_000;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(2026, 5, 1, 21, 0));
});
afterEach(() => vi.useRealTimers());

/** A window over a record that says the hint is due, whose claim answers `won`. */
function openWindow(won: boolean) {
	const record = {
		claim: vi.fn<WorkbenchStarHintRecord['claim']>(() => Promise.resolve(won)),
		count: vi.fn<WorkbenchStarHintRecord['count']>(() => Promise.resolve(true)),
	};
	return { hint: new WorkbenchStarHintModel(record), record };
}

// A person meets this hint once in their life, so a hint that shows twice, too early or for good
// would go unnoticed here and annoy everyone else.
describe('WorkbenchStarHintModel', () => {
	it('shows once the window has settled and won the claim, and leaves with its day', async () => {
		const { hint, record } = openWindow(true);
		hint.recordUse();
		hint.recordUse();
		await vi.advanceTimersByTimeAsync(2 * MINUTE);
		hint.offer();
		expect(record.claim).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(MINUTE);
		hint.offer();
		hint.offer();
		await vi.advanceTimersByTimeAsync(0);
		expect(hint.getSnapshot()).toBe(true);
		expect(record.claim).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(2 * 60 * MINUTE);
		expect(hint.getSnapshot()).toBe(true);
		expect(record.count).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(60 * MINUTE);
		expect(hint.getSnapshot()).toBe(false);
		hint.recordUse();
		expect(record.count).toHaveBeenCalledTimes(2);
	});

	it('shows nothing where another Client won the claim', async () => {
		const { hint } = openWindow(false);
		hint.recordUse();
		await vi.advanceTimersByTimeAsync(3 * MINUTE);
		hint.offer();
		await vi.advanceTimersByTimeAsync(0);
		expect(hint.getSnapshot()).toBe(false);
	});

	it('asks nothing of a person who opened the page, now or in another Client', async () => {
		const { hint, record } = openWindow(true);
		hint.recordUse();
		await vi.advanceTimersByTimeAsync(3 * MINUTE);
		hint.follow();
		expect(record.claim).toHaveBeenCalledTimes(1);
		hint.offer();
		await vi.advanceTimersByTimeAsync(0);
		expect(hint.getSnapshot()).toBe(false);
	});
});
