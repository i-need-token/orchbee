import type { UsageAccount } from './usageAccounts';
import { rowSpan, type UsageMoment } from './usage-range';
import type { UsageTable } from './usage-table';
import { usageSums } from './usage-view';

/**
 * The tokens each account used in the window it runs through, the longer one where it has two, by its
 * key. An account is absent where nobody knows when its window began, or which models it is for.
 */
export function accountTokens(
	table: UsageTable,
	accounts: readonly UsageAccount[],
	moment: UsageMoment,
): ReadonlyMap<string, number> {
	return new Map(
		accounts.flatMap(({ key, long, members, models, short }) => {
			const span = (long ?? short)?.span ?? null;
			if (span === null || models !== null) return [];
			const { tokens } = usageSums(table, rowSpan(span, moment), { account: members });
			return [[key, tokens] as const];
		}),
	);
}
