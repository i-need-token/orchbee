import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LimitsAgents, MachineLimits } from '../../types/workbench-limits';
import type { UsageOutcome, UsageQuestion } from '../../types/workbench-usage';
import { WorkbenchLimitsWatch } from '../WorkbenchLimitsWatch';

const START = Date.UTC(2026, 11, 29, 12);
const MINUTE = 60_000;

/**
 * One machine with accounts of `agent`, each told its limits so many minutes ago or never, and
 * answering with `answer` when it is asked. `asked` holds the names of those that were.
 */
function machine({
	agent = 'codex',
	answer = 'asked',
	told,
}: {
	readonly agent?: string;
	readonly answer?: 'asked' | 'failed';
	readonly told: Readonly<Record<string, number | null>>;
}) {
	const asked: string[] = [];
	const names = Object.keys(told);
	const times = new Map<string, number>();
	for (const [name, ago] of Object.entries(told)) {
		if (ago !== null) times.set(name, START - ago * MINUTE);
	}
	const report = (): MachineLimits['report'] => ({
		accounts: names.map((name) => ({ agent, name })),
		asks: [agent],
		limits: [...times].map(([name, at]) => ({
			account: names.indexOf(name),
			at,
			windows: [{ minutes: 10_080, reached: [], used: 2_000 }],
		})),
		version: [...times].join(),
	});
	const answered = (question: UsageQuestion): UsageOutcome => {
		if (question.kind !== 'ask') {
			return { answer: { kind: 'limits', limits: report() }, kind: 'answered', machines: [] };
		}
		asked.push(question.account);
		if (answer === 'failed') {
			return { answer: { kind: 'refused', reason: 'failed' }, kind: 'answered', machines: [] };
		}
		times.set(question.account, Date.now());
		return { answer: { kind: 'asked', limits: report() }, kind: 'answered', machines: [] };
	};
	const limits = new WorkbenchLimitsWatch({
		ask: (_machine, question) => Promise.resolve(answered(question)),
	});
	/** An answer of the Agent's own tells `name` its limits. */
	const tell = (name: string): void => void times.set(name, Date.now());
	return { asked, limits, tell };
}

const passes = (minutes: number): Promise<unknown> => vi.advanceTimersByTimeAsync(minutes * MINUTE);
/** An Agent that is open since `since`, by the label it is reported with. */
const open = (since: number, label = 'codex'): LimitsAgents => ({
	open: new Map([['local', new Map([[label, since]])]]),
	working: false,
});
const none: LimitsAgents = { open: new Map(), working: false };
const HOUR_AGO = START - 60 * MINUTE;

describe('An account that is asked without a press', () => {
	beforeEach(() => vi.useFakeTimers({ now: START }));
	afterEach(() => vi.useRealTimers());

	it.each([
		['claude-code', 'claude'],
		['codex', 'codex'],
		['antigravity', 'agy'],
	])('is asked every five minutes without news while its %s is open', async (agent, label) => {
		const { asked, limits } = machine({ agent, told: { home: 60 } });
		limits.show(true);
		limits.hear(none);
		await passes(60);
		expect(asked).toEqual([]);

		limits.hear(open(HOUR_AGO, label));
		await passes(1);
		expect(asked).toHaveLength(1);
		await passes(10);
		expect(asked).toHaveLength(3);

		limits.show(false);
		await passes(60);
		limits.show(true);
		limits.hear(none);
		await passes(60);
		expect(asked).toHaveLength(3);
	});

	it('waits from its last news, or from when its Agent was opened', async () => {
		const recent = machine({ told: { home: 1 } });
		recent.limits.show(true);
		recent.limits.hear(open(HOUR_AGO));
		await passes(3.9);
		expect(recent.asked).toEqual([]);
		await passes(0.2);
		expect(recent.asked).toHaveLength(1);

		const opened = machine({ told: { home: null } });
		opened.limits.show(true);
		opened.limits.hear(open(Date.now()));
		await passes(4.9);
		expect(opened.asked).toEqual([]);
		await passes(0.2);
		expect(opened.asked).toHaveLength(1);
	});

	it('is one that had news by itself, where an Agent has several', async () => {
		const { asked, limits, tell } = machine({ told: { first: 600, second: 60 } });
		limits.show(true);
		limits.hear(open(START));
		await passes(5.1);
		expect(asked).toEqual(['second']);

		tell('first');
		limits.hear(open(START));
		await passes(11);
		expect(asked).toEqual(['second', 'first', 'first']);

		tell('second');
		limits.hear(open(START));
		await passes(5.1);
		expect(asked.slice(3).sort()).toEqual(['first', 'second']);
	});

	it('is none that the person hid', async () => {
		const { asked, limits } = machine({ told: { home: 60 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO), ['local codex home']);
		await passes(30);
		expect(asked).toEqual([]);
	});

	it('is left alone for an hour after its Agent could not say', async () => {
		const { asked, limits } = machine({ answer: 'failed', told: { home: 600 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(61);
		expect(asked).toHaveLength(1);
		await passes(2);
		expect(asked).toHaveLength(2);
	});

	it('is not asked just as the computer wakes up', async () => {
		const { asked, limits } = machine({ told: { home: 5 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(1);
		vi.setSystemTime(START + 8 * 60 * MINUTE);
		await passes(2.5);
		expect(asked).toEqual([]);
		await passes(1);
		expect(asked).toHaveLength(1);
	});
});
