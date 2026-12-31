import type { UsageAccount } from './usageAccounts';

/**
 * Those of `accounts` that are used on one of `machines`, listed under it. The one whose key is `kept`
 * stays wherever it is used.
 */
export function accountsOn(
	accounts: readonly UsageAccount[],
	machines: ReadonlySet<string>,
	kept: string | undefined,
): readonly UsageAccount[] {
	return accounts.flatMap((account) => {
		const machine = account.machines.find((each) => machines.has(each));
		if (machine !== undefined) return [{ ...account, machine }];
		return account.key === kept ? [account] : [];
	});
}
