import { type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { LimitsAsking } from '../../../types/workbench-limits';
import { formatWorkbenchAgentProvider } from '../../../utils/workbench-agent-names';
import { MINUTES_AN_HOUR, minuteOnClock } from '../../workbench-usage-page/model/usage-clock';
import { formatTime, formatTold } from '../../workbench-usage-page/utils/time-format';

/** What an account's plan is called, as it is written in a line of its own. */
export function planName(plan: string): string {
	return plan.charAt(0).toUpperCase() + plan.slice(1);
}

/**
 * How old an account's numbers are, which its Agent was `told` in Unix milliseconds, and whether they
 * still hold for now; null where it has none.
 */
export function limitsAge(
	intl: IntlShape,
	told: number | null,
	now: number,
): { readonly isFresh: boolean; readonly words: string } | null {
	if (told === null) return null;
	const at = minuteOnClock(told);
	const ago = now - at;
	if (ago < 1) {
		return { isFresh: true, words: intl.formatMessage(workbenchMessages.limitsJustUpdated) };
	}
	const isFresh = ago < MINUTES_AN_HOUR;
	return {
		isFresh,
		words: intl.formatMessage(
			isFresh ? workbenchMessages.limitsUpdated : workbenchMessages.limitsAsOf,
			{ when: formatTold(intl, at, now) },
		),
	};
}

/** Why the last press on refresh brought nothing; null once something was told since. */
export function limitsRefusal(
	intl: IntlShape,
	{ agent, told }: { readonly agent: string; readonly told: number | null },
	asking: LimitsAsking | undefined,
): string | null {
	if (asking?.kind !== 'refused' || (told !== null && told > asking.at)) return null;
	const product = { agent: formatWorkbenchAgentProvider(intl, agent) };
	switch (asking.reason) {
		case 'signed-out':
			return intl.formatMessage(workbenchMessages.limitsSignedOut, product);
		case 'no-plan':
			return intl.formatMessage(workbenchMessages.limitsNoPlan);
		case 'too-soon':
			if (asking.until === undefined || asking.until <= Date.now()) return null;
			return intl.formatMessage(workbenchMessages.limitsTooSoon, {
				time: formatTime(intl, minuteOnClock(asking.until)),
			});
		case 'outdated':
			return intl.formatMessage(workbenchMessages.limitsOutdated, product);
		// No press is refused so.
		case 'person-only':
			return null;
		case 'failed':
			return intl.formatMessage(workbenchMessages.limitsFailed, product);
	}
}
