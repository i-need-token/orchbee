import { WorkbenchMachineIdSchema } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { estimatedAccounts } from '../estimatedAccounts';
import { usageAccounts } from '../usageAccounts';
import { type MachineUsage, type UsageReport, usageTable } from '../usage-table';

const HERE: WorkbenchPlacement = 'local';
const THERE = WorkbenchMachineIdSchema.parse('f31ba0fa6f66d5fd0e01b475e4adc12b');
const HOUR = 60;
/** Midnight of a day on the person's clock, in minutes since 1970. */
const DAY = 24 * HOUR * 20_800;
const WEEK = 7 * 24 * HOUR;
const MINUTE = 60_000;

/** The report of a machine that holds one conversation, with the answers it gave from some minutes on. */
function holding(
	machine: WorkbenchPlacement,
	id: string,
	times: readonly (readonly [minute: number, answers: number])[],
	limits: UsageReport['limits'] = [],
	account: UsageReport['accounts'][number] = { agent: 'codex', name: '.codex' },
): MachineUsage {
	const nothing = times.map(() => 0);
	const answers = times.map(([, count]) => count);
	return {
		machine,
		report: {
			accounts: [account],
			conversations: [{ account: 0, agent: account.agent, id }],
			fineFrom: DAY,
			limits,
			missing: [],
			models: [
				{
					id: 'gpt-6-astra',
					price: {
						cacheRead: 0,
						cacheWrite: 0,
						cacheWriteHour: 0,
						input: 4,
						kind: 'listed',
						output: 0,
					},
				},
			],
			priced: '2026-12-23',
			projects: [],
			rows: {
				answers,
				cacheRead: nothing,
				cacheWrite: nothing,
				cacheWriteHour: nothing,
				conversation: nothing,
				cost: nothing,
				input: answers.map((count) => count * 100),
				minute: times.map(([minute]) => minute),
				model: nothing,
				output: nothing,
				reasoning: nothing,
				subagent: nothing,
			},
			unread: 0,
			version: '1',
		},
	};
}

function told(at: number, used: number, resetsAt: number): UsageReport['limits'] {
	return [{ account: 0, at, windows: [{ minutes: WEEK, reached: [], resetsAt, used }] }];
}

/** What the person's clock is behind UTC at `minute` of it, in milliseconds. */
const offset = (minute: number): number => new Date(minute * MINUTE).getTimezoneOffset() * MINUTE;

const requestsOf = (sources: readonly MachineUsage[]): number =>
	usageTable(sources).requests.reduce((sum, count) => sum + count, 0);

describe('usage of several machines', () => {
	it('counts a conversation that was taken along to another computer once', () => {
		const before = [
			[DAY + 9 * HOUR, 3],
			[DAY + 9 * HOUR + 5, 4],
		] as const;
		const after = [...before, [DAY + 11 * HOUR, 5], [DAY + 24 * HOUR, 6]] as const;
		expect(requestsOf([holding(HERE, 'a', before), holding(THERE, 'a', after)])).toBe(18);
		expect(requestsOf([holding(THERE, 'a', after), holding(HERE, 'a', before)])).toBe(18);
		// A long history says no more than the day of its older rows.
		expect(requestsOf([holding(HERE, 'a', [[DAY, 7]]), holding(THERE, 'a', after)])).toBe(18);
	});

	it('adds up what the machines did themselves', () => {
		const times = [[DAY + 9 * HOUR, 3]] as const;
		expect(requestsOf([holding(HERE, 'a', times), holding(THERE, 'b', times)])).toBe(6);
	});

	it('shows a subscription that both use once, by the last word on it', () => {
		const now = DAY * MINUTE;
		const end = now + 3_000 * MINUTE;
		const here = holding(HERE, 'a', [], told(now - 5 * MINUTE, 9_700, end));
		const same = holding(THERE, 'b', [], told(now - 300 * MINUTE, 5_400, end + 1_000));
		const other = holding(THERE, 'b', [], told(now - 300 * MINUTE, 5_400, end + 90 * MINUTE));
		const used = (sources: readonly MachineUsage[]): readonly unknown[] =>
			usageAccounts(sources, now).map(({ long, members }) => [members.size, long?.used]);
		expect(used([same, here])).toEqual([[2, 0.97]]);
		expect(used([other, here])).toEqual([
			[1, 0.97],
			[1, 0.54],
		]);
	});

	it('works out how far a week is that only its end is told of, from what all of them used', () => {
		// The day before `DAY` the account used up a week that started again at `DAY`.
		const [end, now] = [DAY * MINUTE + offset(DAY), DAY + 24 * HOUR];
		const limits = [
			{
				account: 0,
				at: end - 24 * HOUR * MINUTE,
				windows: [
					{
						minutes: WEEK,
						reached: [{ at: end - 24 * HOUR * MINUTE, resetsAt: end }],
						resetsAt: end + WEEK * MINUTE,
					},
				],
			},
		];
		const account = { agent: 'claude-code', id: '5b2f' };
		const here = holding(
			HERE,
			'a',
			[
				[DAY - WEEK, 1],
				[DAY - 48 * HOUR, 5],
				[DAY + 60, 2],
			],
			limits,
			{
				...account,
				name: '.claude',
			},
		);
		const there = holding(
			THERE,
			'b',
			[
				[DAY - 72 * HOUR, 2],
				[DAY + 120, 2],
			],
			[],
			{
				...account,
				name: '.claude-work',
			},
		);
		const used = (sources: readonly MachineUsage[]): readonly unknown[] => {
			const table = usageTable(sources);
			const times = { fineFrom: table.fineFrom, first: table.minute[0] ?? now, now };
			const accounts = usageAccounts(sources, now * MINUTE + offset(now));
			return estimatedAccounts(accounts, table, times).map(({ long, machine, name }) => [
				machine,
				name,
				long?.used,
			]);
		};
		expect(used([here])).toEqual([[HERE, '.claude', 2 / 6]]);
		expect(used([here, there])).toEqual([[HERE, '.claude', 4 / 8]]);
		expect(used([there, here])).toEqual([[THERE, '.claude-work', 4 / 8]]);
	});
});
