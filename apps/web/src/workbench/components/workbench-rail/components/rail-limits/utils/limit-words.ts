import { type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { LimitsAsking } from '../../../../../types/workbench-limits';
import { formatWorkbenchAgentProvider } from '../../../../../utils/workbench-agent-names';
import { MINUTES_AN_HOUR, minuteOnClock } from '../../../../workbench-usage-page/model/usage-clock';
import {
	formatAllowance,
	formatTime,
	formatTold,
} from '../../../../workbench-usage-page/utils/time-format';
import { formatShare } from '../../../../workbench-usage-page/utils/usage-format';
import type { LimitAccount } from '../model/limit-accounts';

/** What an account's plan is called; null where nobody said. */
export function planName({ plan }: LimitAccount): string | null {
	return plan === null ? null : plan.charAt(0).toUpperCase() + plan.slice(1);
}

/** How old an account's numbers are, and whether they still hold for now; null where it has none. */
export function accountAge(
	intl: IntlShape,
	{ told }: LimitAccount,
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
function refusalOf(
	intl: IntlShape,
	{ agent, told }: LimitAccount,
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

/** What there is to say of an account below its numbers, or in their place; mostly nothing. */
export function accountNote(
	intl: IntlShape,
	account: LimitAccount,
	asking: LimitsAsking | undefined,
): string | null {
	const refusal = refusalOf(intl, account, asking);
	if (refusal !== null || account.parts.length > 0) return refusal;
	return asking?.kind === 'asking'
		? intl.formatMessage(workbenchMessages.limitsAsking, {
				agent: formatWorkbenchAgentProvider(intl, account.agent),
			})
		: intl.formatMessage(workbenchMessages.limitsUntold);
}

/** What a ring says, for a person who does not see it; `machine` is another one the account is on. */
export function limitsInWords(
	intl: IntlShape,
	account: LimitAccount,
	machine: string | undefined,
): string {
	const [main] = account.parts;
	return intl.formatList(
		[
			formatWorkbenchAgentProvider(intl, account.agent),
			account.name,
			...(machine === undefined ? [] : [`@${machine}`]),
			...(main?.windows ?? []).map((window) =>
				intl.formatMessage(workbenchMessages.limitsUsed, {
					share: formatShare(intl, window.used),
					window: formatAllowance(intl, window.minutes),
				}),
			),
		],
		{ style: 'narrow', type: 'conjunction' },
	);
}
