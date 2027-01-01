import {
	UNTOLD_LIMITS_KEY,
	type WorkbenchShownLimits,
} from '../../../../../../workbench-layout-storage';
import type { MachineLimits } from '../../../../../types/workbench-limits';
import {
	toldLines,
	untoldLines,
	type AccountLine,
} from '../../../../workbench-usage-page/model/account-lines';
import { accountParts } from '../../../../workbench-usage-page/model/account-parts';
import { inOrder } from '../../../../workbench-usage-page/model/inOrder';
import type { UsageSpan } from '../../../../workbench-usage-page/model/usage-clock';
import { accountKey } from '../../../../workbench-usage-page/model/usage-table';
import {
	usageAccounts,
	type UsageAccount,
} from '../../../../workbench-usage-page/model/usageAccounts';

/** An account of a person's, with everything somebody was told that it may still use. */
export interface LimitAccount extends Omit<AccountLine, 'parts'> {
	/**
	 * What it may use: first what is for all models, or for the Agent's own, and then what is for some.
	 * Empty where nobody was told.
	 */
	readonly parts: readonly LimitPart[];
	/** Its place among all of them by itself, whatever order the person gives them. */
	readonly place: number;
}

/** What has a ring in the rail. */
export interface RailLimit {
	/** The account; null for the one ring of all those nobody was told of. */
	readonly account: LimitAccount | null;
	readonly keys: readonly string[];
}

/** What an account may use of some models, or of all of them. */
interface LimitPart {
	/** The models, by the name their Agent has for them; null for all. */
	readonly models: string | null;
	/** Its allowances, the shorter first, each with how much of it is used. */
	readonly windows: readonly LimitWindow[];
}

interface LimitWindow {
	readonly minutes: number | null;
	readonly span: UsageSpan | null;
	/** When its Agent was told how much is used, on the person's clock. */
	readonly told: number | null;
	/** From 0 to 1. */
	readonly used: number;
}

/** The accounts the rail shows by itself, until a person chooses. */
const FIRST_SHOWN = 3;
const DAY_MILLISECONDS = 24 * 60 * 60_000;
const UNTOLD_RING: RailLimit = { account: null, keys: [UNTOLD_LIMITS_KEY] };

/** Whether nobody was told what the account may use now: it was never asked, or too long ago. */
export function isUntold({ parts }: LimitAccount): boolean {
	return parts.length === 0;
}

function named(account: LimitAccount, keys: readonly string[]): boolean {
	return account.keys.some((key) => keys.includes(key));
}

/** The allowances of which somebody knows how much is used. */
function knownWindows({ long, short }: UsageAccount): readonly LimitWindow[] {
	return [short, long].flatMap((window) =>
		window === null || window.used === null
			? []
			: { minutes: window.minutes, span: window.span, told: window.told, used: window.used },
	);
}

/** Where in `order` those go that it says nothing of: after the last account it has a place for. */
function placeOfOthers(order: readonly string[]): number {
	const last = order.filter((key) => key !== UNTOLD_LIMITS_KEY).at(-1);
	return last === undefined ? 0 : order.indexOf(last) + 0.5;
}

/**
 * The accounts that the machines know, one machine after the other as `machineOrder` has them, and
 * those of one machine in the person's `order`, else in its own. So none changes its place when there
 * is news of it or of another.
 */
export function limitAccounts(
	machines: readonly MachineLimits[],
	machineOrder: readonly string[],
	order: readonly string[],
	now: number,
): readonly LimitAccount[] {
	const spoken = usageAccounts(machines, now).filter((part) => knownWindows(part).length > 0);
	const told = toldLines(accountParts(spoken), machines);
	const lines = [...told, ...untoldLines(machines, new Set(told.flatMap(({ keys }) => keys)))];
	const placeOf = ({ keys, machine }: AccountLine): number => {
		const own = machines.find((each) => each.machine === machine)?.report.accounts ?? [];
		return own.findIndex((account) => keys.includes(accountKey(machine, account)));
	};
	const machineOf = ({ machine }: Pick<AccountLine, 'machine'>): number => {
		const place = machineOrder.indexOf(machine);
		return place < 0 ? machineOrder.length : place;
	};
	const known = lines
		.sort((left, right) => machineOf(left) - machineOf(right) || placeOf(left) - placeOf(right))
		.map(({ parts, ...line }, place) => ({
			...line,
			parts: parts.map((part) => ({ models: part.models, windows: knownWindows(part) })),
			place,
		}));
	return [...inOrder(known, order, placeOfOthers(order))].sort(
		(left, right) => machineOf(left) - machineOf(right),
	);
}

/**
 * Which half of its account's ring in the rail shows an allowance, the one at `place` of `part`: a
 * ring has two halves for the two allowances of the first part, and none for one alone.
 */
export function ringHalf(
	{ parts }: LimitAccount,
	part: number,
	place: number,
): 'left' | 'right' | undefined {
	if (part > 0 || (parts[0]?.windows.length ?? 0) < 2) return undefined;
	return place === 0 ? 'left' : 'right';
}

/**
 * The accounts that have a ring of their own in the rail: those a person chose, and beside them the
 * ones used last that they said nothing about, until there are enough. Which were used last counts in
 * whole days, so that accounts in use at the same time do not take turns in the rail. The order a
 * person gives them does not count, so that no ring goes by being moved.
 */
export function shownLimitAccounts(
	accounts: readonly LimitAccount[],
	{ hidden, shown }: WorkbenchShownLimits,
	now: number,
): readonly LimitAccount[] {
	// The clock of another machine may be ahead.
	const daysSince = (account: LimitAccount): number =>
		Math.max(0, Math.floor((now - (account.told ?? 0)) / DAY_MILLISECONDS));
	const allowed = accounts.filter((account) => !named(account, hidden));
	const chosen = allowed.filter((account) => named(account, shown));
	const open = allowed
		.filter((account) => !isUntold(account) && !named(account, shown))
		.sort((left, right) => daysSince(left) - daysSince(right) || left.place - right.place)
		.slice(0, Math.max(0, FIRST_SHOWN - chosen.length));
	return accounts.filter((account) => chosen.includes(account) || open.includes(account));
}

/**
 * The rail's rings from top to bottom, in the person's `order`: one for each account of `shown`, and if
 * it `gathers` them the one of those nobody was told of, which is the last until a person moves it.
 */
export function railLimits(
	shown: readonly LimitAccount[],
	gathers: boolean,
	order: readonly string[],
): readonly RailLimit[] {
	const rings = shown.map((account): RailLimit => ({ account, keys: account.keys }));
	return inOrder(gathers ? [...rings, UNTOLD_RING] : rings, order, placeOfOthers(order));
}

/**
 * What a person chooses by turning one account on or off: all others stay as they are now, also those
 * that the rail decided on by itself. It still decides on those that nobody was told of.
 */
export function chooseLimitAccount(
	accounts: readonly LimitAccount[],
	choice: WorkbenchShownLimits,
	account: LimitAccount,
	now: number,
): WorkbenchShownLimits {
	const before = shownLimitAccounts(accounts, choice, now);
	const next = before.includes(account)
		? before.filter((each) => each !== account)
		: [...before, account];
	const keysOf = (some: readonly LimitAccount[]): readonly string[] =>
		some.flatMap(({ keys }) => keys);
	const here = keysOf(accounts);
	const away = (keys: readonly string[]): readonly string[] =>
		keys.filter((key) => !here.includes(key));
	const out = accounts.filter(
		(each) =>
			!next.includes(each) && (each === account || !isUntold(each) || named(each, choice.hidden)),
	);
	return {
		...choice,
		hidden: [...away(choice.hidden), ...keysOf(out)],
		shown: [...away(choice.shown), ...keysOf(next)],
	};
}

/**
 * What a person chooses by having `asked` an account nobody was told of, as it was before its answer:
 * that it has a ring of its own from then on, beside those there were, unless they hid it before.
 */
export function answeredLimitAccount(
	accounts: readonly LimitAccount[],
	choice: WorkbenchShownLimits,
	asked: LimitAccount,
	now: number,
): WorkbenchShownLimits {
	const before = accounts.map((each) => (named(each, asked.keys) ? asked : each));
	const stays =
		!before.includes(asked) ||
		named(asked, choice.hidden) ||
		shownLimitAccounts(before, choice, now).includes(asked);
	return stays ? choice : chooseLimitAccount(before, choice, asked, now);
}

/** What a person chooses by turning the one ring of the accounts nobody was told of on or off. */
export function chooseUntoldRing(choice: WorkbenchShownLimits): WorkbenchShownLimits {
	const others = choice.hidden.filter((key) => key !== UNTOLD_LIMITS_KEY);
	return {
		...choice,
		hidden: others.length < choice.hidden.length ? others : [...others, UNTOLD_LIMITS_KEY],
	};
}

/** Where the one that goes by `key` stands in `list`; -1 for nowhere. */
function placeIn(list: readonly Pick<RailLimit, 'keys'>[], key: string | null | undefined): number {
	return list.findIndex(({ keys }) => key !== null && key !== undefined && keys.includes(key));
}

/**
 * What a person chooses by moving the one of the `rings` that goes by `moved` before the one that goes
 * by `before`, or to the end for null. All others keep their order, also the accounts without a ring:
 * it passes none of those that stand below the ring it comes to stand under.
 */
export function moveRailLimit(
	accounts: readonly LimitAccount[],
	choice: WorkbenchShownLimits,
	rings: readonly RailLimit[],
	moved: string,
	before: string | null,
): WorkbenchShownLimits {
	const known: readonly Pick<RailLimit, 'keys'>[] = [...accounts, UNTOLD_RING];
	const here = new Set(known.flatMap(({ keys }) => keys));
	// A machine that is away may come back with its accounts.
	const away = choice.order.filter((key) => !here.has(key)).map((key) => ({ keys: [key] }));
	const all = inOrder([...known, ...away], choice.order, placeOfOthers(choice.order));
	const own = all[placeIn(all, moved)];
	if (own === undefined) return choice;
	const others = all.filter((each) => each !== own);
	const still = rings.filter(({ keys }) => !keys.includes(moved));
	const next = placeIn(still, before);
	const above = still[(next < 0 ? still.length : next) - 1];
	const place =
		above === undefined
			? Math.max(0, placeIn(others, still[0]?.keys[0]))
			: placeIn(others, above.keys[0]) + 1;
	return {
		...choice,
		order: [...others.slice(0, place), own, ...others.slice(place)].flatMap(({ keys }) => keys),
	};
}
