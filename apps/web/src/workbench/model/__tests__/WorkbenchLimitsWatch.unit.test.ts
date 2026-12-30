import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LimitsAgents, MachineLimits } from '../../types/workbench-limits';
import type { UsageOutcome, UsageQuestion } from '../../types/workbench-usage';
import { WorkbenchLimitsWatch } from '../WorkbenchLimitsWatch';

const START = Date.UTC(2026, 11, 29, 12);
const MINUTE = 60_000;

/**
 * One machine whose Codex was told its limits `told` minutes ago and answers with `answer` when it
 * is asked. `asked` holds the minutes at which it was.
 */
function machine({ answer = 'asked', told }: { answer?: 'asked' | 'failed'; told: number }) {
	const asked: number[] = [];
	let at = START - told * MINUTE;
	const report = (): MachineLimits['report'] => ({
		accounts: [{ agent: 'codex', name: '~/.codex' }],
		asks: ['codex'],
		limits: [{ account: 0, at, windows: [{ minutes: 10_080, reached: [], used: 2_000 }] }],
		version: `at-${at}`,
	});
	const answered = (question: UsageQuestion): UsageOutcome => {
		if (question.kind !== 'ask') {
			return { answer: { kind: 'limits', limits: report() }, kind: 'answered', machines: [] };
		}
		asked.push((Date.now() - START) / MINUTE);
		if (answer === 'failed') {
			return { answer: { kind: 'refused', reason: 'failed' }, kind: 'answered', machines: [] };
		}
		at = Date.now();
		return { answer: { kind: 'asked', limits: report() }, kind: 'answered', machines: [] };
	};
	const limits = new WorkbenchLimitsWatch({
		ask: (_machine, question) => Promise.resolve(answered(question)),
	});
	return { asked, limits };
}

const passes = (minutes: number): Promise<unknown> => vi.advanceTimersByTimeAsync(minutes * MINUTE);
/** What the Agents do while a Codex is open that began or ended nothing since `since`. */
const open = (since: number): LimitsAgents => ({
	codex: new Map([['local', since]]),
	working: false,
});
const none: LimitsAgents = { codex: new Map(), working: false };

describe('An Agent that is asked without a press', () => {
	beforeEach(() => vi.useFakeTimers({ now: START }));
	afterEach(() => vi.useRealTimers());

	it('is an open Codex that was told nothing new for ten minutes, and no other', async () => {
		const { asked, limits } = machine({ told: 5 });
		limits.show(true);
		limits.hear(none);
		await passes(60);
		expect(asked).toEqual([]);

		limits.hear(open(START - 60 * MINUTE));
		await passes(1);
		expect(asked).toHaveLength(1);
		await passes(25);
		expect(asked).toHaveLength(3);

		limits.show(false);
		await passes(60);
		limits.show(true);
		limits.hear(none);
		await passes(60);
		expect(asked).toHaveLength(3);
	});

	it('is not asked while an answer here is recent or one of them just began', async () => {
		const recent = machine({ told: 4 });
		recent.limits.show(true);
		recent.limits.hear(open(START - 60 * MINUTE));
		await passes(5.9);
		expect(recent.asked).toEqual([]);
		await passes(0.2);
		expect(recent.asked).toHaveLength(1);

		const began = machine({ told: 600 });
		began.limits.show(true);
		began.limits.hear(open(Date.now()));
		await passes(9.9);
		expect(began.asked).toEqual([]);
	});

	it('is left alone for an hour after it could not say', async () => {
		const { asked, limits } = machine({ answer: 'failed', told: 600 });
		limits.show(true);
		limits.hear(open(START - 60 * MINUTE));
		await passes(61);
		expect(asked).toHaveLength(1);
		await passes(2);
		expect(asked).toHaveLength(2);
	});

	it('is not asked just as the computer wakes up', async () => {
		const { asked, limits } = machine({ told: 5 });
		limits.show(true);
		limits.hear(open(START - 60 * MINUTE));
		await passes(1);
		vi.setSystemTime(START + 8 * 60 * MINUTE);
		await passes(5);
		expect(asked).toEqual([]);
		await passes(2.1);
		expect(asked).toHaveLength(1);
	});
});
