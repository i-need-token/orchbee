import { type IntlShape, usagePageMessages, workbenchMessages } from '@orchbee/i18n';

import { formatWorkbenchAgentProvider } from '../../../utils/workbench-agent-names';
import { limitFill } from '../../limit-meter/utils/limitFill';
import { timeGone } from '../../limit-meter/utils/timeGone';
import { planName } from '../../limit-refresh/utils/limit-words';
import type { LimitsPicture } from '../components/share-view/utils/drawLimits';
import { pressingParts } from '../model/account-parts';
import type { UsageAccount, UsageWindow } from '../model/usageAccounts';
import { clockDate } from '../model/usage-clock';
import { formatAllowance, formatReset } from './time-format';
import { formatShare } from './usage-format';

/** More than a picture can show so that they are read at a glance. */
const MOST_ACCOUNTS = 6;

/**
 * What the accounts have used of their plans as a picture for others, in the order the page has: their
 * Agents and plans, and no name of an account. Null where no Agent was told.
 */
export function limitsPicture(
	intl: IntlShape,
	accounts: readonly UsageAccount[],
	now: number,
): LimitsPicture | null {
	const windowsOf = (window: UsageWindow | null): LimitsPicture['accounts'][number]['windows'] => {
		if (window === null || window.used === null || window.estimated) return [];
		const { minutes, span, used } = window;
		const drawn = {
			fill: limitFill(window, now),
			gone: timeGone(span, now),
			name: formatAllowance(intl, minutes),
			reset:
				span === null
					? ''
					: intl.formatMessage(workbenchMessages.limitsResets, {
							when: formatReset(intl, span.to, now),
						}),
			share: formatShare(intl, used),
		};
		return [drawn];
	};
	const shown = pressingParts(accounts)
		.flat()
		.map(({ agent, long, models, plan, short }) => ({
			agent,
			name: formatWorkbenchAgentProvider(intl, agent),
			plan: [models, plan === null ? null : planName(plan)]
				.filter((word) => word !== null)
				.join(' · '),
			windows: [...windowsOf(short), ...windowsOf(long)],
		}))
		.filter(({ windows }) => windows.length > 0)
		.slice(0, MOST_ACCOUNTS);
	if (shown.length === 0) return null;
	const windows = shown.flatMap((account) => account.windows);
	const drawn = new Set(
		windows.flatMap(({ fill, gone }) => [fill?.tone, gone === null ? undefined : 'time']),
	);
	return {
		about: intl.formatDate(clockDate(now), {
			dateStyle: 'long',
			timeStyle: 'short',
			timeZone: 'UTC',
		}),
		accounts: shown,
		keys: [
			{ name: intl.formatMessage(usagePageMessages.quotaUsed), tone: 'used' as const },
			{ name: intl.formatMessage(workbenchMessages.limitsTime), tone: 'time' as const },
			{ name: intl.formatMessage(workbenchMessages.limitsPastTime), tone: 'ahead' as const },
			{ name: intl.formatMessage(workbenchMessages.limitsScarce), tone: 'scarce' as const },
		].filter(({ tone }) => drawn.has(tone)),
		title: intl.formatMessage(usagePageMessages.shareLimitsTitle),
	};
}
