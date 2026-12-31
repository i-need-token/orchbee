import type { UsageAccount } from './usageAccounts';

/**
 * `accounts` by the subscription each is a part of: first what holds for all models, or for the
 * Agent's own, and then what holds for some of them alone.
 */
export function accountParts(
	accounts: readonly UsageAccount[],
): readonly (readonly UsageAccount[])[] {
	const groups: UsageAccount[][] = [];
	for (const part of accounts) {
		const group = groups.find(([first]) =>
			[...part.members].some((member) => first?.members.has(member)),
		);
		if (group === undefined) groups.push([part]);
		else group.push(part);
	}
	return groups.map((parts) =>
		parts.sort((left, right) => Number(left.models !== null) - Number(right.models !== null)),
	);
}

/** The same, the subscriptions that are nearest to an end first. */
export function pressingParts(
	accounts: readonly UsageAccount[],
): readonly (readonly UsageAccount[])[] {
	const fullest = (parts: readonly UsageAccount[]): number =>
		Math.max(...parts.flatMap(({ long, short }) => [long?.used ?? -1, short?.used ?? -1]));
	return [...accountParts(accounts)].sort((left, right) => fullest(right) - fullest(left));
}
