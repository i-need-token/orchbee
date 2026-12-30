import { type IntlShape, usagePageMessages, workbenchMessages } from '@orchbee/i18n';

import { formatWorkbenchAgentProvider } from '../../../utils/workbench-agent-names';
import { isLimitScarce } from '../../limit-meter/utils/isLimitScarce';
import { limitLayers } from '../../limit-meter/utils/limitLayers';
import { timeGone } from '../../limit-meter/utils/timeGone';
import type { LimitsPicture } from '../components/share-view/utils/drawLimits';
import type { UsageAccount, UsageWindow } from '../model/usageAccounts';
import { clockDate, MINUTES_A_DAY } from '../model/usage-clock';
import { formatLength, formatReset } from './time-format';
import { formatShare } from './usage-format';

/** More than a picture can show so that they are read at a glance. */
const MOST_ACCOUNTS = 6;
const WEEK_MINUTES = 7 * MINUTES_A_DAY;

/**
 * What the accounts have used of their plans as a picture for others: their Agents and plans, and no
 * name of an account. Null where no Agent was told.
 */
export function limitsPicture(
	intl: IntlShape,
	accounts: readonly UsageAccount[],
	now: number,
): LimitsPicture | null {
	const windowOf = (
		window: UsageWindow | null,
	): LimitsPicture['accounts'][number]['windows'][number] => {
		if (window === null || window.used === null || window.estimated) return null;
		const { minutes, span, used } = window;
		return {
			gone: timeGone(span, now),
			layers: limitLayers(window, now),
			name: lengthName(intl, minutes),
			reset:
				span === null
					? ''
					: intl.formatMessage(workbenchMessages.limitsResets, {
							when: formatReset(intl, span.to, now),
						}),
			scarce: isLimitScarce(used),
			share: formatShare(intl, used),
		};
	};
	const names = new Intl.Collator(intl.locale, { numeric: true });
	const known = accounts
		.map(({ agent, long, models, name, plan, short }) => ({
			account: {
				agent,
				name: formatWorkbenchAgentProvider(intl, agent),
				plan: [plan === null ? null : plan.charAt(0).toUpperCase() + plan.slice(1), models]
					.filter((word) => word !== null)
					.join(' · '),
				windows: [windowOf(short), windowOf(long)],
			},
			folder: name,
			models: models ?? '',
		}))
		.filter(({ account }) => account.windows.some((window) => window !== null))
		.sort(
			(left, right) =>
				names.compare(left.account.name, right.account.name) ||
				names.compare(left.folder, right.folder) ||
				names.compare(left.models, right.models),
		);
	if (known.length === 0) return null;
	return {
		about: intl.formatDate(clockDate(now), {
			dateStyle: 'long',
			timeStyle: 'short',
			timeZone: 'UTC',
		}),
		accounts: known.slice(0, MOST_ACCOUNTS).map(({ account }) => account),
		keys: {
			past: intl.formatMessage(workbenchMessages.limitsPastTime),
			time: intl.formatMessage(workbenchMessages.limitsTime),
			used: intl.formatMessage(usagePageMessages.quotaUsed),
		},
		title: intl.formatMessage(usagePageMessages.shareLimitsTitle),
	};
}

function lengthName(intl: IntlShape, minutes: number | null): string {
	if (minutes === null) return intl.formatMessage(usagePageMessages.quota);
	return minutes === WEEK_MINUTES
		? intl.formatMessage(usagePageMessages.quotaWeek)
		: formatLength(intl, minutes);
}
