import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import { MINUTES_A_DAY, minuteOnClock, type UsageSpan } from './usage-clock';
import { accountKey, knownAccounts, type MachineAccounts, type UsageReport } from './usage-table';

type ReportedAccount = UsageReport['accounts'][number];
type ReportedLimits = UsageReport['limits'][number];
type ReportedWindow = ReportedLimits['windows'][number];

/** A time in which an account may use so much. */
export interface UsageWindow {
	/** How long it lasts, where the provider says. */
	readonly minutes: number | null;
	/** From when to when it runs, on the person's clock; null while nobody knows. */
	readonly span: UsageSpan | null;
	/** The share used, from 0 to 1; null when nothing says so. */
	readonly used: number | null;
	/** When that was said, on the person's clock; null where nobody said it. */
	readonly told: number | null;
	/** Whether `used` was not told but worked out from an earlier window that was used up. */
	readonly estimated: boolean;
	/** The times it was used up, oldest first, each until then. */
	readonly reached: readonly UsageSpan[];
}

/** What one account may still use. */
export interface UsageAccount {
	readonly key: string;
	readonly agent: string;
	/** The folder of the account. */
	readonly name: string;
	/** The machine it is listed under: this computer if it is one of several, else one of them. */
	readonly machine: WorkbenchPlacement;
	/** Every machine it is used on. */
	readonly machines: readonly WorkbenchPlacement[];
	/** The models its windows are for, when they are not for all. */
	readonly models: string | null;
	readonly plan: string | null;
	/** When its Agent was last told how much is used, in Unix milliseconds; null if it never was. */
	readonly told: number | null;
	/** The fuller one of the windows of at most a day. */
	readonly short: UsageWindow | null;
	/** The fuller one of the longer windows. */
	readonly long: UsageWindow | null;
	/** The keys of the table's accounts that use it: a folder on each of the machines. */
	readonly members: ReadonlySet<string>;
}

/** The computer the Session runs on. */
const HERE = 'local';
/** What the report counts a used up window as. */
const USED_UP = 10_000;
const MINUTE_MILLISECONDS = 60_000;

/** `items` in groups of the same key, both in the order they came in. */
function grouped<Item>(
	items: readonly Item[],
	keyOf: (item: Item) => string,
): readonly (readonly Item[])[] {
	const groups = new Map<string, Item[]>();
	for (const item of items) {
		const key = keyOf(item);
		const group = groups.get(key);
		if (group === undefined) groups.set(key, [item]);
		else group.push(item);
	}
	return [...groups.values()];
}

/** One window as it was said at some time, with everything else that was said with it. */
interface Word {
	readonly key: string;
	readonly machine: WorkbenchPlacement;
	readonly account: ReportedAccount;
	readonly limits: ReportedLimits;
	readonly window: ReportedWindow;
}

function runs({ window: { resetsAt } }: Word, now: number): boolean {
	return resetsAt === undefined || resetsAt > now;
}

/** Two records of one end may lie some seconds apart. */
function endOnClock(resetsAt: number): number {
	return minuteOnClock(resetsAt + MINUTE_MILLISECONDS / 2);
}

/** When the window that `words` are about was used up: what several machines say of it is once. */
function reachedOf(words: readonly Word[]): readonly UsageSpan[] {
	const ends = new Map<number, UsageSpan>();
	for (const { window } of words) {
		for (const { at, resetsAt } of window.reached) {
			const [end, to] = [endOnClock(resetsAt), minuteOnClock(at)];
			const known = ends.get(end);
			const from = end - (window.minutes ?? 0);
			ends.set(end, { from, to: Math.min(to, known?.to ?? to) });
		}
	}
	return [...ends.values()].sort((left, right) => left.to - right.to);
}

/** The window that several words are about, by the last one that still holds. */
function windowOf(words: readonly Word[], now: number): UsageWindow | null {
	const isTold = ({ window: { used } }: Word): boolean => used !== undefined;
	const [word] = [...words].sort(
		(left, right) =>
			Number(runs(right, now)) - Number(runs(left, now)) ||
			Number(isTold(right)) - Number(isTold(left)) ||
			right.limits.at - left.limits.at,
	);
	if (word === undefined) return null;
	const { minutes = null, resetsAt, used } = word.window;
	const reached = reachedOf(words);
	// It started again since the Agent was last told, and nothing of it was used that one knows of.
	if (!runs(word, now)) {
		return { estimated: false, minutes, reached, span: null, told: null, used: 0 };
	}
	const to = resetsAt === undefined ? null : endOnClock(resetsAt);
	return {
		estimated: false,
		minutes,
		reached,
		span: to === null || minutes === null ? null : { from: to - minutes, to },
		told: used === undefined ? null : minuteOnClock(word.limits.at),
		used: used === undefined ? null : used / USED_UP,
	};
}

function fullest(windows: readonly UsageWindow[]): UsageWindow | null {
	const [first] = [...windows].sort(
		(left, right) =>
			(right.used ?? -1) - (left.used ?? -1) || (right.minutes ?? 0) - (left.minutes ?? 0),
	);
	return first ?? null;
}

/** The account that `words` are about, which is `known` by a name and on some machines. */
function accountOf(
	words: readonly Word[],
	known: ReturnType<typeof knownAccounts>,
	now: number,
): UsageAccount | null {
	const [newest] = [...words].sort((left, right) => right.limits.at - left.limits.at);
	if (newest === undefined) return null;
	const { machines, name } = known.get(newest.key) ?? { machines: [], name: newest.account.name };
	const models = newest.window.models ?? null;
	const windows = grouped(words, ({ window }) => String(window.minutes))
		.map((ofOne) => windowOf(ofOne, now))
		.filter((window) => window !== null);
	const isShort = ({ minutes }: UsageWindow): boolean =>
		minutes !== null && minutes <= MINUTES_A_DAY;
	const told = words.flatMap(({ limits, window }) => (window.used === undefined ? [] : limits.at));
	return {
		agent: newest.account.agent,
		key: `${newest.key} ${models ?? ''}`,
		long: fullest(windows.filter((window) => !isShort(window))),
		machine: machines[0] ?? newest.machine,
		machines: machines.length === 0 ? [newest.machine] : machines,
		members: new Set([newest.key]),
		models,
		name,
		plan: words.find(({ limits }) => limits.plan !== undefined)?.limits.plan ?? null,
		short: fullest(windows.filter(isShort)),
		told: told.length === 0 ? null : Math.max(...told),
	};
}

/**
 * Whether two machines know of the same subscription, as they do when a person signs in on both: a
 * window of the same length ends at the same moment. Those of two subscriptions seldom do, and two
 * folders of one machine are never taken for one.
 */
function sameSubscription(left: UsageAccount, right: UsageAccount): boolean {
	const same = (one: UsageWindow | null, other: UsageWindow | null): boolean =>
		one !== null &&
		other !== null &&
		one.minutes === other.minutes &&
		one.span !== null &&
		other.span !== null &&
		Math.abs(one.span.to - other.span.to) <= 1;
	return same(left.long, right.long) || same(left.short, right.short);
}

/** The accounts of which the machines know how much they may use. */
export function usageAccounts(
	sources: readonly MachineAccounts[],
	now: number,
): readonly UsageAccount[] {
	const words = sources.flatMap(({ machine, report }): readonly Word[] =>
		report.limits.flatMap((limits) => {
			// The contract admits no limits without their account.
			const account = report.accounts[limits.account];
			if (account === undefined) return [];
			const key = accountKey(machine, account);
			return limits.windows.map((window) => ({ account, key, limits, machine, window }));
		}),
	);
	const known = knownAccounts(sources);
	const accounts = grouped(words, ({ key, window }) => `${key} ${window.models ?? ''}`)
		.map((ofOne) => accountOf(ofOne, known, now))
		.filter((account) => account !== null);
	const sure = new Set(
		words.filter(({ account }) => account.id !== undefined).map(({ key }) => key),
	);
	const alike = grouped(accounts, ({ agent, key, members, models, name }) =>
		[...members].some((member) => sure.has(member)) ? key : `${agent} ${name} ${models ?? ''}`,
	);
	return alike.flatMap(joined);
}

/** `alike`, accounts of one name on several machines, with those that are one put together. */
function joined(alike: readonly UsageAccount[]): readonly UsageAccount[] {
	const apart: UsageAccount[] = [];
	const newestFirst = [...alike].sort((left, right) => (right.told ?? 0) - (left.told ?? 0));
	for (const older of newestFirst) {
		const place = apart.findIndex((other) => sameSubscription(other, older));
		const newer = apart[place];
		if (newer === undefined) {
			apart.push(older);
			continue;
		}
		apart[place] = {
			...newer,
			// Whichever machine was told last, the account stays the same one.
			key: newer.key < older.key ? newer.key : older.key,
			long: newer.long ?? older.long,
			machine: older.machine === HERE ? HERE : newer.machine,
			machines: [...new Set([...newer.machines, ...older.machines])],
			members: new Set([...newer.members, ...older.members]),
			plan: newer.plan ?? older.plan,
			short: newer.short ?? older.short,
		};
	}
	return apart;
}
