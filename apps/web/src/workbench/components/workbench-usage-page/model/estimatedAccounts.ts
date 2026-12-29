import { STEP_MINUTES, type UsageSpan } from './usage-clock';
import { rowSpan, type UsageRowTimes } from './usage-range';
import type { UsageTable } from './usage-table';
import { reachesBack, usageSums } from './usage-view';
import type { UsageAccount, UsageWindow } from './usageAccounts';

/** The share of what an account could use that others may have used unnoticed. */
const DOUBT = 0.1;

/**
 * `accounts` with how much of a window is used where nobody says so, as Claude Code does only once it
 * is used up. What the account used in it is compared, at list prices, with what it could use in the
 * last one that was used up.
 */
export function estimatedAccounts(
	accounts: readonly UsageAccount[],
	table: UsageTable,
	times: UsageRowTimes,
): readonly UsageAccount[] {
	return accounts.map((account) => {
		const { long } = account;
		if (long === null) return account;
		const used = usedOf(account, long, table, times);
		return used === null ? account : { ...account, long: { ...long, estimated: true, used } };
	});
}

/** The share of `window` that `account` used; null where that cannot be told. */
function usedOf(
	{ agent, members }: UsageAccount,
	window: UsageWindow,
	table: UsageTable,
	times: UsageRowTimes,
): number | null {
	const [last, { span }] = [window.reached.at(-1), window];
	if (window.used !== null || span === null || last === undefined || last.to > span.from) {
		return null;
	}
	const full = { from: last.from, to: last.to + STEP_MINUTES };
	const agents = new Set([agent]);
	if (!reachesBack(table, full.from, { agent: agents })) return null;
	const nobody = table.members.account.filter(
		(other) => other.agent === agent && other.name === '',
	);
	const unknown = new Set(nobody.map(({ key }) => key));
	const sumsOf = (time: UsageSpan, account: ReadonlySet<string>) =>
		usageSums(table, rowSpan(time, times), { account, agent: agents });
	const could = sumsOf(full, members);
	const doubt =
		unknown.size === 0 ? 0 : Math.max(sumsOf(full, unknown).cost, sumsOf(span, unknown).cost);
	// Conversations that cannot be told apart any more stand in rows of whole days.
	if (could.folded || doubt > could.cost * DOUBT) return null;
	const share = sumsOf(span, members).cost / could.cost;
	// More than all of it says that the allowance is another one now.
	return share <= 1 ? share : null;
}
