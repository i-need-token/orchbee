import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import type { ShownUsage } from '../hooks/useShownUsage';
import type { UsageColor } from '../model/usage-colors';
import { larger } from '../model/usage-series';
import {
	USAGE_COST_KINDS,
	type UsageDimension,
	type UsageMember,
	type UsageTable,
} from '../model/usage-table';
import {
	joinedSums,
	metricOf,
	ownsConversations,
	type UsageMetric,
	type UsageSums,
} from '../model/usage-view';
import { formatNames } from './formatNames';
import { KIND_MESSAGES } from './kind-messages';
import { placesOfAlike } from './placesOfAlike';
import { formatCost, formatMetric, formatShare, formatTokens } from './usage-format';
import { listColumns } from './usage-lists';

/** What a row says in the columns of its list. */
interface UsageRowAmounts {
	/** Nothing for a column that does not count it. */
	readonly amounts: ReadonlyMap<UsageMetric, string>;
	/** Its part of all that the list is sorted by; empty where a part would say nothing. */
	readonly share: string;
}

export interface UsageListRow extends UsageRowAmounts {
	readonly key: string;
	readonly name: string;
	/** What tells it from others of the same name, such as where a folder lies. */
	readonly detail?: string | undefined;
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

interface MemberListOptions {
	readonly dimension: UsageDimension;
	/** What the list is sorted by. */
	readonly metric: UsageMetric;
	readonly shown: ShownUsage;
}

interface MemberRowsOptions extends MemberListOptions {
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	readonly table: UsageTable;
}

/** Writes what some of the members of a list come to; null for one that was not used. */
function writer(
	intl: IntlShape,
	{ dimension, metric, shown }: MemberListOptions,
): (sums: UsageSums | null) => UsageRowAmounts {
	const shares = shown.view.shares[dimension];
	const columns = listColumns(dimension);
	const largest = new Map(
		columns.map((column) => [
			column,
			shares.reduce((most, { sums }) => Math.max(most, metricOf(sums, column) ?? 0), 0),
		]),
	);
	const all = shares.reduce((sum, { sums }) => sum + (metricOf(sums, metric) ?? 0), 0);
	// A share of something says nothing where the members have parts in common.
	const parted =
		metric !== 'cache-rate' && (metric !== 'conversations' || ownsConversations(dimension));
	const written = (sums: UsageSums, column: UsageMetric): string => {
		const amount = metricOf(sums, column) ?? 0;
		const unpriced = column === 'cost' && sums.unpriced > 0;
		if (amount === 0 && (unpriced || sums.given === 0)) return NO_AMOUNT;
		const more = unpriced || (column === 'conversations' && sums.folded);
		return `${formatMetric(intl, column, amount, largest.get(column))}${more ? '+' : ''}`;
	};
	return (sums) => ({
		amounts: new Map(
			columns.map((column) => [column, sums === null ? NO_AMOUNT : written(sums, column)]),
		),
		share:
			sums !== null && parted && all > 0
				? formatShare(intl, (metricOf(sums, metric) ?? 0) / all)
				: '',
	});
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
	const write = writer(intl, { dimension, metric, shown });
	const detailOf = detailsOf(
		intl,
		shares.map(({ member }) => member),
		nameOf,
	);
	const rowOf = (member: UsageMember, place: number, sums: UsageSums | null): UsageListRow => ({
		...write(sums),
		chosen: chosen?.has(member.key) === true,
		color: shown.series.split === dimension ? shown.series.colors.get(place) : undefined,
		detail: detailOf(member) || undefined,
		key: member.key,
		name: nameOf(dimension, member),
	});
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

/** What the members that a list does not name come to together. */
export function restAmounts(
	intl: IntlShape,
	options: MemberListOptions,
	named: ReadonlySet<string>,
): UsageRowAmounts {
	const { dimension, metric, shown } = options;
	const rest = shown.view.shares[dimension].filter(({ member }) => !named.has(member.key));
	const { amounts, share } = writer(intl, options)(joinedSums(rest.map(({ sums }) => sums)));
	if (ownsConversations(dimension)) return { amounts, share };
	// One conversation may have used several of them.
	const counted = [...amounts].filter(([column]) => column !== 'conversations');
	return { amounts: new Map(counted), share: metric === 'conversations' ? '' : share };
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

/** The rows of the kinds of tokens, with what the money went to besides them. */
export function kindRows(
	intl: IntlShape,
	metric: UsageMetric,
	{ series, view: { total } }: ShownUsage,
): readonly UsageListRow[] {
	const lead = metric === 'cost' ? 'cost' : 'tokens';
	const parts = USAGE_COST_KINDS.map((kind) => ({
		cost: total.costOf[kind],
		kind,
		tokens: kind === 'other' ? 0 : total.tokensOf[kind],
	}))
		.filter(({ cost, tokens }) => cost > 0 || tokens > 0)
		.sort((left, right) => right[lead] - left[lead]);
	const all = parts.reduce((sum, part) => sum + part[lead], 0);
	const most = parts.reduce((largest, { cost }) => Math.max(largest, cost), 0);
	const shareOf = (amount: number): string =>
		amount > 0 && all > 0 ? formatShare(intl, amount / all) : '';
	return parts.flatMap(({ kind, ...part }): readonly UsageListRow[] => [
		{
			amounts: new Map([
				['tokens', part.tokens > 0 ? formatTokens(intl, part.tokens) : NO_AMOUNT],
				['cost', part.cost > 0 ? formatCost(intl, part.cost, most) : NO_AMOUNT],
			]),
			color:
				series.split === 'kind' ? series.colors.get(USAGE_COST_KINDS.indexOf(kind)) : undefined,
			key: kind,
			name: intl.formatMessage(KIND_MESSAGES[kind]),
			share: shareOf(part[lead]),
		},
		...(kind === 'output' && total.thinking > 0
			? [
					{
						amounts: new Map([['tokens' as const, formatTokens(intl, total.thinking)]]),
						inner: true,
						key: 'thinking',
						name: intl.formatMessage(usagePageMessages.kindThinking),
						share: lead === 'tokens' ? shareOf(total.thinking) : '',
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
	const costs = shares.speed.map(({ sums }) => sums.cost);
	const most = costs.reduce((largest, cost) => Math.max(largest, cost), 0);
	const all = costs.reduce((sum, cost) => sum + cost, 0);
	return rows.flatMap((row) => {
		const extra = shares.speed.find(({ member }) => member.key === row.key)?.sums.extra ?? 0;
		if (extra <= 0) return [row];
		return [
			row,
			{
				amounts: new Map([['cost' as const, formatCost(intl, extra, most)]]),
				inner: true,
				key: `${row.key} extra`,
				name: intl.formatMessage(usagePageMessages.listSpeedExtra),
				share: metric === 'cost' ? formatShare(intl, extra / all) : '',
			},
		];
	});
}
