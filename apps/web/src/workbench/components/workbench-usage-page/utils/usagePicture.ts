import { type IntlShape, type MessageDescriptor, usagePageMessages } from '@orchbee/i18n';

import type { UsagePicture } from '../components/share-view/utils/drawPicture';
import type { ShownUsage } from '../hooks/useShownUsage';
import { chartShapes } from '../model/chartShapes';
import type { TrendForm } from '../model/trendShapes';
import { trendMarks } from '../model/trendMarks';
import { plainColor } from '../model/usage-colors';
import { lineHue } from '../model/usage-series';
import {
	USAGE_DIMENSIONS,
	type UsageDimension,
	type UsageMember,
	type UsageTable,
} from '../model/usage-table';
import { metricOf, USAGE_METRICS, type UsageMetric } from '../model/usage-view';
import { formatNames } from './formatNames';
import { METRIC_MESSAGES } from './metric-messages';
import { seriesName } from './seriesName';
import { formatMarks, formatSpan } from './time-format';
import { formatMetric, formatShare } from './usage-format';

/** What the picture says in place of names that are nobody else's business. */
const PRIVATE: Readonly<Partial<Record<UsageDimension, MessageDescriptor>>> = {
	account: usagePageMessages.shareOneAccount,
	conversation: usagePageMessages.shareOneConversation,
	machine: usagePageMessages.shareOneMachine,
	project: usagePageMessages.shareOneFolder,
	worktree: usagePageMessages.shareOneWorktree,
};
const LEAST_BETWEEN_MARKS = 96;

interface UsagePictureOptions {
	/** The first minute whose rows are of five minutes. */
	readonly fineFrom: number;
	readonly form: TrendForm;
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	/** The minute it is on the person's clock. */
	readonly now: number;
	readonly shown: ShownUsage;
	readonly table: UsageTable;
}

/** What the page shows as a picture for others: no name of a folder, conversation, machine or account. */
export function usagePicture(
	intl: IntlShape,
	{ fineFrom, form, metric, nameOf, now, shown, table }: UsagePictureOptions,
): UsagePicture {
	const { account, chosen, series, span, view } = shown;
	const { buckets, total, unit } = view;
	const amountOf = (counted: UsageMetric): string => {
		const amount = metricOf(total, counted);
		const more =
			(counted === 'cost' && total.unpriced > 0) || (counted === 'conversations' && total.folded);
		return amount === null ? '–' : `${formatMetric(intl, counted, amount)}${more ? '+' : ''}`;
	};
	const narrowed = USAGE_DIMENSIONS.flatMap((dimension) => {
		const keys = chosen[dimension];
		if (keys === undefined) return [];
		const hidden = PRIVATE[dimension];
		if (hidden !== undefined) return [intl.formatMessage(hidden, { count: keys.size })];
		const members = table.members[dimension].filter(({ key }) => keys.has(key));
		return [
			formatNames(
				intl,
				members.map((member) => nameOf(dimension, member)),
			),
		];
	});
	// The account that is shown alone goes without its name, and its Agent is what others know.
	const alone =
		account === null ? [] : [nameOf('agent', { key: account.agent, name: account.agent })];
	const all = series.series.reduce((sum, { amount }) => sum + amount, 0);
	return {
		// A picture outlives the year it was made in.
		about: [
			formatSpan(intl, span, now, { dated: true, month: 'long' }),
			...alone,
			...narrowed,
		].join(' · '),
		amount: amountOf(metric),
		chart: (room) => chartShapes(shown, { fineFrom, form, metric, partial: false }, room),
		// A chart without parts is one of a single color.
		colors: series.series.length === 0 ? [plainColor(0)] : series.series.map(({ color }) => color),
		facts: USAGE_METRICS.filter((counted) => counted !== metric).map((counted) => ({
			amount: amountOf(counted),
			name: intl.formatMessage(METRIC_MESSAGES[counted]),
		})),
		lineHue: lineHue(series),
		marks: ({ centers, edges }) => {
			const axis = { least: LEAST_BETWEEN_MARKS, width: edges.at(-1) ?? 0 };
			return formatMarks(intl, trendMarks(unit, buckets, centers, axis));
		},
		parts: series.series.map((entry) => ({
			color: entry.color,
			name: seriesName(intl, series, entry, nameOf),
			share: formatShare(intl, entry.amount / all),
		})),
		peakName: (at) => {
			const sums = buckets[at]?.sums;
			return formatMetric(intl, metric, (sums && metricOf(sums, metric)) ?? 0);
		},
		what: intl.formatMessage(METRIC_MESSAGES[metric]),
	};
}
