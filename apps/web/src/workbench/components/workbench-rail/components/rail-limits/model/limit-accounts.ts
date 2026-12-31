import type { WorkbenchShownLimits } from '../../../../../../workbench-layout-storage';
import type { LimitsAccount, MachineLimits } from '../../../../../types/workbench-limits';
import type { WorkbenchPlacement } from '../../../../../types/workbench-usage';
import { accountParts } from '../../../../workbench-usage-page/model/account-parts';
import type { UsageSpan } from '../../../../workbench-usage-page/model/usage-clock';
import { accountKey, knownAccounts } from '../../../../workbench-usage-page/model/usage-table';
import {
	usageAccounts,
	type UsageAccount,
} from '../../../../workbench-usage-page/model/usageAccounts';

/** An account of a person's, with everything it may still use. */
export interface LimitAccount {
	/** The keys that name it: one for each folder it has on a machine. */
	readonly keys: readonly string[];
	readonly agent: string;
	/** Its folder. */
	readonly name: string;
	/** The machine it is used on: this computer if it is one of several. */
	readonly machine: WorkbenchPlacement;
	readonly plan: string | null;
	/** When its Agent was last told, in Unix milliseconds; null if it never was. */
	readonly told: number | null;
	/**
	 * What it may use: first what is for all models, or for the Agent's own, and then what is for some.
	 * Empty where nobody was told.
	 */
	readonly parts: readonly LimitPart[];
	/** Where its Agent's own command can say it; null where none can. */
	readonly asks: { readonly account: LimitsAccount; readonly machine: WorkbenchPlacement } | null;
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

/**
 * The accounts that the machines know, one machine after the other as `order` has them, and those with
 * nothing told last on each. So none changes its place when there is news of another.
 */
export function limitAccounts(
	machines: readonly MachineLimits[],
	order: readonly string[],
	now: number,
): readonly LimitAccount[] {
	const asksOf = (keys: readonly string[]): LimitAccount['asks'] => {
		for (const { machine, report } of machines) {
			const account = report.accounts.find((each) => keys.includes(accountKey(machine, each)));
			if (account !== undefined && report.asks.includes(account.agent)) return { account, machine };
		}
		return null;
	};
	const spoken = usageAccounts(machines, now).filter((part) => knownWindows(part).length > 0);
	const told = accountParts(spoken).flatMap((parts): readonly LimitAccount[] => {
		const [main] = parts;
		if (main === undefined) return [];
		const keys = [...new Set(parts.flatMap(({ members }) => [...members]))];
		return [
			{
				agent: main.agent,
				asks: asksOf(keys),
				keys,
				machine: main.machine,
				name: main.name,
				parts: parts.map((part) => ({ models: part.models, windows: knownWindows(part) })),
				plan: parts.find(({ plan }) => plan !== null)?.plan ?? null,
				told: Math.max(...parts.map((part) => part.told ?? 0)) || null,
			},
		];
	});
	const untold = [...knownAccounts(machines)].flatMap(([key, known]): readonly LimitAccount[] => {
		if (told.some(({ keys }) => keys.includes(key))) return [];
		const asks = asksOf([key]);
		const [machine] = known.machines;
		// Nothing can be said of an account whose Agent cannot be asked, and nothing done.
		if (asks === null || machine === undefined) return [];
		const { agent } = asks.account;
		return [
			{ agent, asks, keys: [key], machine, name: known.name, parts: [], plan: null, told: null },
		];
	});
	const placeOf = ({ machine }: LimitAccount): number => {
		const place = order.indexOf(machine);
		return place < 0 ? order.length : place;
	};
	return [...told, ...untold].sort((left, right) => placeOf(left) - placeOf(right));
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
 * The accounts that the rail shows: those a person chose, and beside them the ones used last that
 * they said nothing about, until there are enough. Which were used last counts in whole days, so that
 * accounts in use at the same time do not take turns in the rail.
 */
export function shownLimitAccounts(
	accounts: readonly LimitAccount[],
	{ hidden, shown }: WorkbenchShownLimits,
	now: number,
): readonly LimitAccount[] {
	// The clock of another machine may be ahead.
	const daysSince = (account: LimitAccount): number =>
		Math.max(0, Math.floor((now - (account.told ?? 0)) / DAY_MILLISECONDS));
	const told = accounts.filter(({ parts }) => parts.length > 0);
	const chosen = told.filter((account) => named(account, shown) && !named(account, hidden));
	const open = told
		.filter((account) => !named(account, shown) && !named(account, hidden))
		.sort((left, right) => daysSince(left) - daysSince(right))
		.slice(0, Math.max(0, FIRST_SHOWN - chosen.length));
	return told.filter((account) => chosen.includes(account) || open.includes(account));
}

/**
 * What a person chooses by turning one account on or off: all others stay as they are now, also those
 * that the rail decided on by itself.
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
	const told = accounts.filter(({ parts }) => parts.length > 0);
	return {
		...choice,
		hidden: [...away(choice.hidden), ...keysOf(told.filter((each) => !next.includes(each)))],
		shown: [...away(choice.shown), ...keysOf(next)],
	};
}
