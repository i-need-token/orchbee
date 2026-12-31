import { type IntlShape, usagePageMessages, workbenchMessages } from '@orchbee/i18n';

import { formatWorkbenchAgentProvider } from '../../../../../utils/workbench-agent-names';
import {
	MINUTES_A_DAY,
	MINUTES_AN_HOUR,
	minuteOnClock,
} from '../../../../workbench-usage-page/model/usage-clock';
import { formatLength, formatTold } from '../../../../workbench-usage-page/utils/time-format';
import { formatShare } from '../../../../workbench-usage-page/utils/usage-format';
import type { LimitAccount } from '../model/limit-accounts';

const WEEK_MINUTES = 7 * MINUTES_A_DAY;
/** What parts the words of a folder's name. */
const PARTS = '-_.';

/** The name of an allowance, by how long it runs. */
export function limitName(intl: IntlShape, minutes: number | null): string {
	if (minutes === null) return intl.formatMessage(usagePageMessages.quota);
	return minutes === WEEK_MINUTES
		? intl.formatMessage(usagePageMessages.quotaWeek)
		: formatLength(intl, minutes);
}

/** How old what is known of an account is, which was `told` in Unix milliseconds. */
export function toldInWords(intl: IntlShape, told: number, now: number): string {
	const at = minuteOnClock(told);
	const ago = now - at;
	if (ago < 1) return intl.formatMessage(workbenchMessages.limitsJustUpdated);
	return intl.formatMessage(
		ago < MINUTES_AN_HOUR ? workbenchMessages.limitsUpdated : workbenchMessages.limitsAsOf,
		{ when: formatTold(intl, at, now) },
	);
}

/** How far all `names` begin alike, in whole words. */
function commonStart(names: readonly string[]): number {
	const [first = '', ...others] = names;
	let end = 0;
	while (end < first.length && others.every((other) => other[end] === first[end])) end += 1;
	const isWhole = names.every((name) => PARTS.includes(name[end] ?? ''));
	return isWhole
		? end
		: Math.max(...[...PARTS].map((part) => first.lastIndexOf(part, end - 1))) + 1;
}

/**
 * What tells `account` from the others of its Agent among `accounts`: its folder without what all of
 * theirs begin with, so that `.claude-work` is `work`. Empty for the one that has nothing more, and for
 * one alone.
 */
export function accountName(account: LimitAccount, accounts: readonly LimitAccount[]): string {
	const names = accounts.filter(({ agent }) => agent === account.agent).map(({ name }) => name);
	if (names.length < 2) return '';
	return account.name.slice(commonStart(names)).replace(/^[-_.]+/u, '');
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
					window: limitName(intl, window.minutes),
				}),
			),
		],
		{ style: 'narrow', type: 'conjunction' },
	);
}
