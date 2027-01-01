import type { LimitsAccount, MachineLimits } from '../../../types/workbench-limits';
import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import { accountKey, knownAccounts } from './usage-table';
import type { UsageAccount } from './usageAccounts';

/** An account as a machine names it on which its Agent's own command can say its limits. */
export interface AskableAccount {
	readonly account: LimitsAccount;
	readonly machine: WorkbenchPlacement;
}

/** An account in a list of what each may still use. */
export interface AccountLine {
	readonly agent: string;
	/** Where its Agent's own command can say it; null where none can. */
	readonly asks: AskableAccount | null;
	/** The keys that name it: one for each folder it has on a machine. */
	readonly keys: readonly string[];
	/** The machine it is listed under, one of those it is used on. */
	readonly machine: WorkbenchPlacement;
	/** Its folder. */
	readonly name: string;
	/**
	 * What it may use: first what is for all models, or for the Agent's own, and then what is for some.
	 * Empty where nobody was told.
	 */
	readonly parts: readonly UsageAccount[];
	readonly plan: string | null;
	/** When its Agent was last told, in Unix milliseconds; null if it never was. */
	readonly told: number | null;
}

/** Where the account that goes by one of `keys` can be asked; null where it cannot. */
function askable(
	machines: readonly MachineLimits[],
	keys: readonly string[],
): AskableAccount | null {
	for (const { machine, report } of machines) {
		const account = report.accounts.find((each) => keys.includes(accountKey(machine, each)));
		if (account !== undefined && report.asks.includes(account.agent)) return { account, machine };
	}
	return null;
}

/** A line for each of `accounts`, which are given by their parts, asked on one of `machines`. */
export function toldLines(
	accounts: readonly (readonly UsageAccount[])[],
	machines: readonly MachineLimits[],
): readonly AccountLine[] {
	return accounts.flatMap((parts) => {
		const [main] = parts;
		if (main === undefined) return [];
		const keys = [...new Set(parts.flatMap(({ members }) => [...members]))].sort();
		return [
			{
				agent: main.agent,
				asks: askable(machines, keys),
				keys,
				machine: main.machine,
				name: main.name,
				parts,
				plan: parts.find(({ plan }) => plan !== null)?.plan ?? null,
				told: Math.max(...parts.map(({ told }) => told ?? 0)) || null,
			},
		];
	});
}

/**
 * A line for each account of `machines` that goes by none of the keys `told`, as far as it can be
 * asked: nothing can be said of any other, and nothing done.
 */
export function untoldLines(
	machines: readonly MachineLimits[],
	told: ReadonlySet<string>,
): readonly AccountLine[] {
	return [...knownAccounts(machines)].flatMap(
		([
			key,
			{
				machines: [machine],
				name,
			},
		]) => {
			const asks = told.has(key) ? null : askable(machines, [key]);
			if (asks === null || machine === undefined) return [];
			const { agent } = asks.account;
			return [{ agent, asks, keys: [key], machine, name, parts: [], plan: null, told: null }];
		},
	);
}
