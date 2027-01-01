import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LimitsAgents, LimitsRefusal, MachineLimits } from '../../types/workbench-limits';
import type { UsageOutcome, UsageQuestion } from '../../types/workbench-usage';
import { WorkbenchLimitsWatch } from '../WorkbenchLimitsWatch';

type UsageAnswer = Extract<UsageOutcome, { readonly kind: 'answered' }>['answer'];

const START = Date.UTC(2026, 11, 29, 12);
const MINUTE = 60_000;
/** The model of the test that has a week of its own, which no answer at work says anything of. */
const ALONE = 'Fable';

/** The last word about an allowance, by the models it is for. */
interface Word {
	readonly at: number;
	readonly models?: string;
	readonly resetsAt?: number;
}

/**
 * One machine with accounts of `agent`, each told its limits so many minutes ago or never. `asked`
 * holds the names of those that were asked, and `minutes` when that was. An answer takes `takes`
 * minutes, and with `personOnly` a press alone has one.
 */
function machine({
	agent = 'codex',
	personOnly = false,
	takes = 0,
	told,
}: {
	readonly agent?: string;
	readonly personOnly?: boolean;
	readonly takes?: number;
	readonly told: Readonly<Record<string, number | null>>;
}) {
	const asked: string[] = [];
	const minutes: number[] = [];
	const names = Object.keys(told);
	const words = new Map<string, readonly Word[]>();
	for (const [name, ago] of Object.entries(told)) {
		if (ago !== null) words.set(name, [{ at: START - ago * MINUTE }]);
	}
	/** When a model alone was used last. */
	let moved = 0;
	let refusal: Pick<LimitsRefusal, 'reason' | 'until'> | null = null;
	const report = (): MachineLimits['report'] => ({
		accounts: names.map((name) => ({ agent, name })),
		asks: [agent],
		limits: [...words].flatMap(([name, own]) => {
			const account = names.indexOf(name);
			const standing = own.filter(({ resetsAt = Infinity }) => resetsAt > Date.now());
			return [
				...standing.map(({ at, ...window }) => ({
					account,
					at,
					windows: [{ minutes: 10_080, reached: [], used: 2_000, ...window }],
				})),
				...standing
					.filter(({ at, models }) => models === ALONE && moved > at)
					.map(() => ({ account, at: moved, windows: [{ models: ALONE, reached: [] }] })),
			];
		}),
		version: String(Date.now()),
	});
	const answered = (question: UsageQuestion): UsageAnswer => {
		if (question.kind !== 'ask') return { kind: 'limits', limits: report() };
		asked.push(question.account);
		minutes.push((Date.now() - START) / MINUTE);
		if (refusal !== null) return { kind: 'refused', ...refusal };
		if (personOnly && question.by === 'clock') return { kind: 'refused', reason: 'person-only' };
		const own = words.get(question.account) ?? [{ at: 0 }];
		words.set(
			question.account,
			own.map(({ models }) => ({ at: Date.now(), ...(models !== undefined && { models }) })),
		);
		return { kind: 'asked', limits: report() };
	};
	const limits = new WorkbenchLimitsWatch({
		ask: async (_machine, question) => {
			const answer = answered(question);
			if (question.kind === 'ask' && takes > 0) {
				await new Promise((resolve) => setTimeout(resolve, takes * MINUTE));
			}
			return { answer, kind: 'answered', machines: [] };
		},
	});
	return {
		asked,
		limits,
		minutes,
		/** Has the questions refused from now on, or answered again. */
		refuse: (next: Pick<LimitsRefusal, 'reason' | 'until'> | null): void => void (refusal = next),
		/** The Agent works for `name` with the model `ALONE`, or with another one. */
		tell: (name: string, model = ''): void => {
			const own = words.get(name) ?? [{ at: 0 }];
			words.set(
				name,
				own.map((word) => (word.models === undefined ? { ...word, at: Date.now() } : word)),
			);
			if (model === ALONE) moved = Date.now();
		},
		words,
	};
}

const passes = (minutes: number): Promise<unknown> => vi.advanceTimersByTimeAsync(minutes * MINUTE);
/** An Agent that is open since `since`, by the label it is reported with. */
const open = (since: number, label = 'codex', working = false): LimitsAgents => ({
	open: new Map([['local', new Map([[label, since]])]]),
	working,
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
		const { asked, limits } = machine({ told: { other: 600, shown: 60 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO), ['local codex shown']);
		await passes(30);
		expect(asked).toEqual([]);
	});

	it('is asked as soon as one of its windows started again, a minute after the last time', async () => {
		const { asked, limits, minutes, words } = machine({ told: { home: null } });
		words.set('home', [{ at: START - MINUTE, resetsAt: START + 2 * MINUTE }]);
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(1.9);
		expect(asked).toEqual([]);
		await passes(0.2);
		expect(asked).toHaveLength(1);

		words.set('home', [{ at: Date.now(), resetsAt: Date.now() + MINUTE / 2 }]);
		limits.hear(open(HOUR_AGO));
		await passes(2);
		expect(asked).toHaveLength(2);
		expect((minutes[1] ?? 0) - (minutes[0] ?? 0)).toBeGreaterThanOrEqual(1);
	});

	it('is not asked out of sight, and at once when the window is back', async () => {
		const { asked, limits } = machine({ told: { home: 4 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		limits.show(false);
		await passes(60);
		expect(asked).toEqual([]);
		limits.show(true);
		await passes(0.1);
		expect(asked).toHaveLength(1);
	});

	it('waits two minutes once the computer wakes up', async () => {
		const { asked, limits } = machine({ told: { home: 3 } });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(1);
		vi.setSystemTime(START + 8 * 60 * MINUTE);
		await passes(1.9);
		expect(asked).toEqual([]);
		await passes(1);
		expect(asked).toHaveLength(1);
	});

	it('is asked again ever later while its Agent cannot say', async () => {
		const { limits, minutes, refuse } = machine({ told: { home: 600 } });
		refuse({ reason: 'failed' });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(46);
		const waits = minutes.slice(1).map((minute, place) => minute - (minutes[place] ?? 0));
		expect(waits.map(Math.round)).toEqual([1, 2, 4, 8, 15, 15]);

		refuse(null);
		await passes(21);
		expect(minutes).toHaveLength(9);
	});

	it('rests until the time that is named to it', async () => {
		const { asked, limits, refuse } = machine({ told: { home: 600 } });
		refuse({ reason: 'too-soon', until: START + 9 * MINUTE });
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(8.9);
		expect(asked).toHaveLength(1);
		await passes(0.2);
		expect(asked).toHaveLength(2);
	});

	it.each(['signed-out', 'no-plan', 'outdated'] as const)(
		'is left alone after %s until it has news or a person presses',
		async (reason) => {
			const { asked, limits, refuse, tell } = machine({ told: { home: 600 } });
			refuse({ reason });
			limits.show(true);
			limits.hear(open(HOUR_AGO));
			await passes(60);
			expect(asked).toHaveLength(1);

			tell('home');
			limits.hear(open(HOUR_AGO));
			await passes(60);
			expect(asked).toHaveLength(2);

			refuse(null);
			void limits.ask('local', { agent: 'codex', name: 'home' });
			await passes(5.1);
			expect(asked).toHaveLength(4);
		},
	);

	it('is left to the presses once it answers those alone', async () => {
		const { asked, limits, tell } = machine({
			personOnly: true,
			takes: 0.1,
			told: { home: 600 },
		});
		limits.show(true);
		limits.hear(open(HOUR_AGO));
		await passes(0.05);
		expect(asked).toHaveLength(1);
		// The press meets the clock's question, whose refusal is no answer to it.
		void limits.ask('local', { agent: 'codex', name: 'home' });
		await passes(1);
		expect(asked).toHaveLength(2);
		expect(limits.getSnapshot().asked.size).toBe(0);

		tell('home');
		limits.hear(open(HOUR_AGO));
		await passes(60);
		expect(asked).toHaveLength(2);
	});

	it('is asked every five minutes at work for the week of a model alone', async () => {
		const { asked, limits, minutes, tell, words } = machine({ told: { home: 0 } });
		words.set('home', [{ at: START }, { at: START, models: ALONE }]);
		limits.show(true);
		limits.hear(open(HOUR_AGO, 'codex', true));
		const works = async (model?: string): Promise<void> => {
			for (let turn = 0; turn < 20; turn += 1) {
				tell('home', model);
				await passes(1);
			}
		};
		await works();
		expect(asked).toEqual([]);

		await works(ALONE);
		expect(asked.length).toBeGreaterThanOrEqual(3);
		const waits = minutes.slice(1).map((minute, place) => minute - (minutes[place] ?? 0));
		expect(Math.min(...waits)).toBeGreaterThanOrEqual(5);
	});
});
