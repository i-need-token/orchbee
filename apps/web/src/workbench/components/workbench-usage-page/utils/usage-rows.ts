import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import type { ShownUsage } from '../hooks/useShownUsage';
import type { UsageColor } from '../model/usage-colors';
import { larger } from '../model/usage-series';
import {
	USAGE_COST_KINDS,
	USAGE_TOKEN_KINDS,
	type UsageCostKind,
	type UsageDimension,
	type UsageMember,
	type UsageTable,
} from '../model/usage-table';
import { metricOf, ownsConversations, type UsageMetric, type UsageSums } from '../model/usage-view';
import { formatNames } from './formatNames';
import { KIND_MESSAGES } from './kind-messages';
import { placesOfAlike } from './placesOfAlike';
import { formatCost, formatMetric, formatShare, formatTokens } from './usage-format';

export interface UsageListRow {
	readonly key: string;
	readonly name: string;
	/** What tells it from others of the same name, such as where a folder lies. */
	readonly detail?: string | undefined;
	readonly amount: string;
	readonly share: string;
	/** The color it has in the chart, where that shows it. */
	readonly color?: UsageColor | undefined;
	/** Whether the person chose it. */
	readonly chosen?: boolean;
	/** Whether it is a part of the row before it. */
	readonly inner?: boolean;
}

/** Stands where a model has no known price, or a rate would be one of nothing. */
const NO_AMOUNT = '–';
/** Nobody reads a longer list, and its rows would take their time to draw. */
const MOST_ROWS = 100;

interface MemberRowsOptions {
	readonly dimension: UsageDimension;
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	readonly shown: ShownUsage;
	readonly table: UsageTable;
}

/** The largest rows of the list of one dimension with those the person chose, and how many are left. */
export function memberRows(
	intl: IntlShape,
	{ dimension, metric, nameOf, shown, table }: MemberRowsOptions,
): { readonly more: number; readonly rows: readonly UsageListRow[] } {
	const chosen = shown.filters[dimension];
	const shares = [...shown.view.shares[dimension]].sort((left, right) =>
		larger(left, right, metric),
	);
	const amountOf = (sums: UsageSums): number => metricOf(sums, metric) ?? 0;
	const most = shares.reduce((largest, { sums }) => Math.max(largest, amountOf(sums)), 0);
	const all = shares.reduce((sum, { sums }) => sum + amountOf(sums), 0);
	// A share of something says nothing where the members have parts in common.
	const parted =
		metric !== 'cache-rate' && (metric !== 'conversations' || ownsConversations(dimension));
	const detailOf = detailsOf(
		intl,
		shares.map(({ member }) => member),
		nameOf,
	);
	const rowOf = (member: UsageMember, place: number, sums: UsageSums | null): UsageListRow => {
		const amount = sums === null ? 0 : amountOf(sums);
		const unpriced = metric === 'cost' && sums !== null && sums.unpriced > 0;
		const more = unpriced || (metric === 'conversations' && sums?.folded === true);
		const nothing = sums !== null && amount === 0 && (unpriced || sums.given === 0);
		return {
			amount: nothing ? NO_AMOUNT : `${formatMetric(intl, metric, amount, most)}${more ? '+' : ''}`,
			chosen: chosen?.has(member.key) === true,
			color: shown.series.split === dimension ? shown.series.colors.get(place) : undefined,
			detail: detailOf(member) || undefined,
			key: member.key,
			name: nameOf(dimension, member),
			share: parted && all > 0 ? formatShare(intl, amount / all) : '',
		};
	};
	const present = new Set(shares.map(({ member }) => member.key));
	const rows = shares
		.filter(({ member }, index) => index < MOST_ROWS || chosen?.has(member.key))
		.map(({ member, place, sums }) => rowOf(member, place, sums));
	return {
		more: shares.length - rows.length,
		rows: [
			...rows,
			// What the person chose and did not use in this time stays in the list, to be taken back.
			...[...(chosen ?? [])].flatMap((key) => {
				if (present.has(key)) return [];
				const place = table.members[dimension].findIndex((other) => other.key === key);
				return [rowOf(table.members[dimension][place] ?? { key, name: key }, place, null)];
			}),
		],
	};
}

/** What stands after the name of a member: where it belongs, or what tells it from its namesakes. */
function detailsOf(
	intl: IntlShape,
	members: readonly UsageMember[],
	nameOf: MemberRowsOptions['nameOf'],
): (member: UsageMember) => string {
	const machineOf = (machine: WorkbenchPlacement): string =>
		nameOf('machine', { key: machine, machine, name: '' });
	const placeOf = ({ machines, project, worktree }: UsageMember): string =>
		machines === undefined
			? (worktree ?? project ?? '')
			: formatNames(intl, machines.map(machineOf));
	// The same place in every row would tell nothing.
	if (new Set(members.map(placeOf)).size > 1) return placeOf;
	const alike = placesOfAlike(members);
	return ({ key }) => alike.get(key) ?? '';
}

interface Part {
	readonly amount: number;
	readonly kind: UsageCostKind;
}

/** The rows of the kinds of tokens, or of what the money went to. */
export function kindRows(
	intl: IntlShape,
	metric: UsageMetric,
	{ series, view: { total } }: ShownUsage,
): readonly UsageListRow[] {
	const cost = metric === 'cost';
	const parts: readonly Part[] = cost
		? USAGE_COST_KINDS.map((kind) => ({ amount: total.costOf[kind], kind }))
		: USAGE_TOKEN_KINDS.map((kind) => ({ amount: total.tokensOf[kind], kind }));
	const present = parts
		.filter(({ amount }) => amount > 0)
		.sort((left, right) => right.amount - left.amount);
	const most = present[0]?.amount ?? 0;
	const all = present.reduce((sum, { amount }) => sum + amount, 0);
	const row = (amount: number): Omit<UsageListRow, 'key' | 'name'> => ({
		amount: cost ? formatCost(intl, amount, most) : formatTokens(intl, amount),
		share: formatShare(intl, amount / all),
	});
	return present.flatMap(({ amount, kind }) => [
		{
			...row(amount),
			color:
				series.split === 'kind' ? series.colors.get(USAGE_COST_KINDS.indexOf(kind)) : undefined,
			key: kind,
			name: intl.formatMessage(KIND_MESSAGES[kind]),
		},
		...(kind === 'output' && !cost && total.thinking > 0
			? [
					{
						...row(total.thinking),
						inner: true,
						key: 'thinking',
						name: intl.formatMessage(usagePageMessages.kindThinking),
					},
				]
			: []),
	]);
}

/** The rows of the speeds, each with what it cost more than the usual one. */
export function speedRows(
	intl: IntlShape,
	rows: readonly UsageListRow[],
	metric: UsageMetric,
	{ view: { shares } }: ShownUsage,
): readonly UsageListRow[] {
	if (metric !== 'cost') return rows;
	const costs = shares.speed.map(({ sums }) => sums.cost);
	const most = costs.reduce((largest, cost) => Math.max(largest, cost), 0);
	const all = costs.reduce((sum, cost) => sum + cost, 0);
	return rows.flatMap((row) => {
		const extra = shares.speed.find(({ member }) => member.key === row.key)?.sums.extra ?? 0;
		if (extra <= 0) return [row];
		return [
			row,
			{
				amount: formatCost(intl, extra, most),
				inner: true,
				key: `${row.key} extra`,
				name: intl.formatMessage(usagePageMessages.listSpeedExtra),
				share: formatShare(intl, extra / all),
			},
		];
	});
}
