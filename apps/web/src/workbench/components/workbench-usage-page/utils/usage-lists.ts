import { type MessageDescriptor, usagePageMessages } from '@orchbee/i18n';

import type { ShownUsage } from '../hooks/useShownUsage';
import type { UsageDimension, UsageMember, UsageTable } from '../model/usage-table';
import { USAGE_METRICS, type UsageMetric, type UsageSplit } from '../model/usage-view';

const TITLES: Readonly<Record<UsageSplit, MessageDescriptor>> = {
	account: usagePageMessages.listAccounts,
	agent: usagePageMessages.listAgents,
	conversation: usagePageMessages.listConversations,
	kind: usagePageMessages.listKinds,
	machine: usagePageMessages.listMachines,
	model: usagePageMessages.listModels,
	project: usagePageMessages.listFolders,
	speed: usagePageMessages.listSpeeds,
	worktree: usagePageMessages.listWorktrees,
	writer: usagePageMessages.listWriters,
};

/** Those of which a single one says something. */
const ALONE: ReadonlySet<UsageSplit> = new Set([
	'agent',
	'conversation',
	'machine',
	'model',
	'project',
]);

/** What stands over the list of `split`. */
export function listTitle(split: UsageSplit): MessageDescriptor {
	return TITLES[split];
}

/** The numbers that the list of `split` has for its rows, in the order they stand in everywhere. */
export function listColumns(split: UsageSplit): readonly UsageMetric[] {
	return USAGE_METRICS.filter((metric) => {
		// The records count requests and conversations as a whole, not by the kinds of their tokens.
		if (split === 'kind') return metric === 'tokens' || metric === 'cost';
		return split !== 'conversation' || metric !== 'conversations';
	});
}

/** The members that a list of `dimension` tells apart: none where there is but one. */
export function toldApart(table: UsageTable, dimension: UsageDimension): ReadonlySet<string> {
	const members = table.members[dimension];
	const keys = (some: readonly UsageMember[]): ReadonlySet<string> =>
		new Set(some.map(({ key }) => key));
	switch (dimension) {
		case 'agent':
		case 'conversation':
		case 'model':
		case 'project':
			return keys(members);
		case 'machine':
		case 'speed':
		case 'worktree':
		case 'writer':
			return keys(members.length > 1 ? members : []);
		case 'account':
			// That of an Agent with a single one is the Agent itself.
			return keys(
				members.filter(({ agent }) => members.filter((other) => other.agent === agent).length > 1),
			);
	}
}

/** Whether the list of `split` says anything: one speed, or one worktree, of all that was used does not. */
export function saysAnything(
	split: UsageSplit,
	{ account, chosen, view: { shares, total } }: ShownUsage,
	table: UsageTable,
): boolean {
	if (split === 'kind') return total.tokens > 0;
	// The page shows that one alone already.
	if (split === 'account' && account !== null) return false;
	const apart = toldApart(table, split);
	const used = shares[split].filter(({ member }) => apart.has(member.key));
	const keys = chosen[split];
	if (keys !== undefined) return used.length > 0 || [...keys].some((key) => apart.has(key));
	// A speed says what it cost more than the usual one.
	const extra = split === 'speed' && used.some(({ sums }) => sums.extra > 0);
	return extra || used.length >= (ALONE.has(split) ? 1 : 2);
}
