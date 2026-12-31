import * as React from 'react';

import type { UsageAccount } from '../model/usageAccounts';
import { dayStart, MINUTES_A_DAY, type UsageSpan } from '../model/usage-clock';
import {
	accountOf,
	rowSpan,
	spanBefore,
	timeSpan,
	type UsageMoment,
	type UsageTime,
	usualPlace,
} from '../model/usage-range';
import { usageRanks, usageSeries, type UsageSeriesList } from '../model/usage-series';
import type { UsageTable } from '../model/usage-table';
import type { UsageChoice } from '../model/UsagePageModel';
import {
	reachesBack,
	type UsageBucket,
	type UsageFilters,
	usageGrains,
	type UsageSplit,
	type UsageSums,
	usageSums,
	type UsageView,
	usageView,
} from '../model/usage-view';

/** What a time comes to piece by piece, and its parts. */
interface FinerUsage {
	readonly buckets: readonly UsageBucket[];
	readonly series: UsageSeriesList;
}

/** What the page shows of all there is, worked out from what the person chose. */
export interface ShownUsage {
	readonly time: UsageTime;
	/** From when to when that goes, also where it lies ahead. */
	readonly span: UsageSpan;
	/** The account that is shown alone, as it is with its cycle. */
	readonly account: UsageAccount | null;
	/** What the person narrowed the page to. */
	readonly chosen: UsageFilters;
	/** All that the numbers are narrowed to, the account that is shown alone included. */
	readonly filters: UsageFilters;
	readonly view: UsageView;
	readonly series: UsageSeriesList;
	/** The same time in pieces of so many minutes, for a chart finer than its units. */
	readonly finer: (grain: number) => FinerUsage;
	/** The time before; null where there is none to compare with. */
	readonly before: { readonly span: UsageSpan; readonly sums: UsageSums } | null;
}

/** The colors of the parts are those of the last month, so that another time does not change them. */
const RECENT_DAYS = 30;

/**
 * What `choice` shows of `table`, its curve divided by `split`. A time is compared with the one before
 * only when the records are `complete`.
 */
export function useShownUsage(
	table: UsageTable,
	choice: UsageChoice,
	split: UsageSplit,
	moment: UsageMoment,
	complete: boolean,
): ShownUsage {
	const { accounts, fineFrom, first, now } = moment;
	const wanted = accountOf(choice.time);
	const account = accounts.find(({ key }) => key === wanted) ?? null;
	// The account may be gone, as its machine is, or its cycle may be over and no new one begun.
	const gone = (wanted !== null && account === null) || timeSpan(choice.time, moment) === null;
	const { filters: chosen, time } = gone ? usualPlace(choice) : choice;
	const span = timeSpan(time, moment) ?? { from: first, to: now };
	// What was not read yet has its room, so that the curve grows and does not stretch.
	const begun = complete ? first : Math.min(first, span.from);
	const { from, to } = rowSpan(span, { ...moment, first: begun });

	// The accounts are new objects with every report, and what they hold seldom changes.
	const members = account === null || gone ? null : [...account.members].sort().join('\n');
	const filters = React.useMemo(
		() => (members === null ? chosen : { ...chosen, account: new Set(members.split('\n')) }),
		[chosen, members],
	);
	const view = React.useMemo(
		() => usageView(table, { filters, span: { from, to }, split }),
		[filters, from, split, table, to],
	);
	const tomorrow = dayStart(now) + MINUTES_A_DAY;
	const ranks = React.useMemo(
		() => usageRanks(table, split, { from: tomorrow - RECENT_DAYS * MINUTES_A_DAY, to: tomorrow }),
		[split, table, tomorrow],
	);
	const series = React.useMemo(
		() => usageSeries(table, view, { filters, metric: choice.metric, split }, ranks),
		[choice.metric, filters, ranks, split, table, view],
	);

	const { metric } = choice;
	const finer = React.useMemo(
		() =>
			(grain: number): FinerUsage => {
				const buckets = usageGrains(table, { filters, span: { from, to }, split }, grain);
				const pieces = { ...view, buckets };
				return { buckets, series: usageSeries(table, pieces, { filters, metric, split }, ranks) };
			},
		[filters, from, metric, ranks, split, table, to, view],
	);

	const earlier = complete ? spanBefore(time, moment) : null;
	const [beforeFrom, beforeTo] = [earlier?.from ?? null, earlier?.to ?? null];
	const before = React.useMemo(() => {
		if (beforeFrom === null || beforeTo === null) return null;
		if (!reachesBack(table, beforeFrom, filters)) return null;
		const whole = { from: beforeFrom, to: beforeTo };
		const sums = usageSums(table, rowSpan(whole, { fineFrom, first, now }), filters);
		return sums.requests === 0 ? null : { span: whole, sums };
	}, [beforeFrom, beforeTo, filters, fineFrom, first, now, table]);
	return {
		account: gone ? null : account,
		before,
		chosen,
		filters,
		finer,
		series,
		span,
		time,
		view,
	};
}
