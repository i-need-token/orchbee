import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { UsageSeries, UsageSeriesList } from '../model/usage-series';
import type { UsageDimension, UsageMember } from '../model/usage-table';
import { KIND_MESSAGES } from './kind-messages';

/** What one part of the curve stands for. */
export function seriesName(
	intl: IntlShape,
	{ split }: UsageSeriesList,
	entry: UsageSeries,
	nameOf: (dimension: UsageDimension, member: UsageMember) => string,
): string {
	if (entry.kind === 'rest') return intl.formatMessage(usagePageMessages.chartRest);
	if (entry.kind === 'cost-kind') return intl.formatMessage(KIND_MESSAGES[entry.costKind]);
	return split === 'kind' ? '' : nameOf(split, entry.member);
}
