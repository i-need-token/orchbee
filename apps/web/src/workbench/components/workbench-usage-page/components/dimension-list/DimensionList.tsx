import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ShownUsage } from '../../hooks/useShownUsage';
import { addsUp } from '../../model/usage-series';
import type { UsageDimension, UsageMember, UsageTable } from '../../model/usage-table';
import type { UsageMetric, UsageSplit } from '../../model/usage-view';
import { memberRows, speedRows } from '../../utils/usage-rows';
import { UsageList } from '../usage-list/UsageList';

interface DimensionListProps {
	readonly dimension: UsageDimension;
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	readonly shown: ShownUsage;
	readonly table: UsageTable;
	readonly onDivide: (split: UsageSplit) => void;
	readonly onShown?: ((keys: readonly string[]) => void) | undefined;
	readonly onToggle: (dimension: UsageDimension, key: string) => void;
	readonly onWiden: (dimension: UsageDimension) => void;
}

const TITLES: Readonly<Record<UsageDimension, MessageDescriptor>> = {
	account: usagePageMessages.listAccounts,
	agent: usagePageMessages.listAgents,
	conversation: usagePageMessages.listConversations,
	machine: usagePageMessages.listMachines,
	model: usagePageMessages.listModels,
	project: usagePageMessages.listFolders,
	speed: usagePageMessages.listSpeeds,
	worktree: usagePageMessages.listWorktrees,
	writer: usagePageMessages.listWriters,
};

/** Those of which a single one says something. */
const ALONE: ReadonlySet<UsageDimension> = new Set([
	'agent',
	'conversation',
	'machine',
	'model',
	'project',
]);

/** What each member of one dimension used, where the page can be narrowed to some of them. */
export function DimensionList({
	dimension,
	metric,
	nameOf,
	onDivide,
	onShown,
	onToggle,
	onWiden,
	shown,
	table,
}: DimensionListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const apart = React.useMemo(() => toldApart(table, dimension), [dimension, table]);
	const chosen = shown.chosen[dimension] !== undefined;
	const { more, rows } = React.useMemo(() => {
		const all = memberRows(intl, { dimension, metric, nameOf, shown, table });
		const told = { more: all.more, rows: all.rows.filter(({ key }) => apart.has(key)) };
		return dimension === 'speed'
			? { ...told, rows: speedRows(intl, told.rows, metric, shown) }
			: told;
	}, [apart, dimension, intl, metric, nameOf, shown, table]);
	// One speed, or one worktree, of all that was used says nothing.
	if (rows.length < (ALONE.has(dimension) || chosen ? 1 : 2)) return null;
	return (
		<UsageList
			more={more}
			painted={shown.series.split === dimension}
			rows={rows}
			title={intl.formatMessage(TITLES[dimension])}
			onClear={() => onWiden(dimension)}
			onPaint={addsUp(dimension, metric) ? () => onDivide(dimension) : null}
			onPress={({ inner, key }) => {
				if (inner !== true) onToggle(dimension, key);
			}}
			onShown={onShown}
		/>
	);
}

/** The members that a list of `dimension` tells apart: none where there is but one. */
function toldApart(table: UsageTable, dimension: UsageDimension): ReadonlySet<string> {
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
