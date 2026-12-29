import { type IntlShape, usagePageMessages, workbenchMessages } from '@orchbee/i18n';

import { formatWorkbenchAgentProvider } from '../../../../../utils/workbench-agent-names';
import { MINUTES_A_DAY, MINUTES_AN_HOUR } from '../../../../workbench-usage-page/model/usage-clock';
import { formatLength } from '../../../../workbench-usage-page/utils/time-format';
import { formatShare } from '../../../../workbench-usage-page/utils/usage-format';
import type { LimitAccount, LimitWindow } from '../model/limit-accounts';

const WEEK_MINUTES = 7 * MINUTES_A_DAY;
/** What parts the words of a folder's name. */
const PARTS = '-_.';
/** Too little of an allowance's time says nothing of the pace. */
const PACE_FROM = 0.1;
/** An allowance that would last until about its end is used evenly. */
const EVEN = 0.05;

/** How long an allowance runs, short as the Sidebar writes every time, in every language. */
export function shortLength(minutes: number | null): string {
	if (minutes === null) return '';
	return minutes < MINUTES_A_DAY
		? `${Math.round(minutes / MINUTES_AN_HOUR)}h`
		: `${Math.round(minutes / MINUTES_A_DAY)}d`;
}

/** The name of an allowance, by how long it runs. */
export function limitName(intl: IntlShape, minutes: number | null): string {
	if (minutes === null) return intl.formatMessage(usagePageMessages.quota);
	return minutes === WEEK_MINUTES
		? intl.formatMessage(usagePageMessages.quotaWeek)
		: formatLength(intl, minutes);
}

/** When `window` is used up if it goes on as it did, where that is well before it starts again. */
export function usedUpAt({ span, used }: LimitWindow, now: number): number | null {
	if (span === null || used === 0 || used >= 1) return null;
	const [gone, length] = [now - span.from, span.to - span.from];
	const at = span.from + gone / used;
	return gone < length * PACE_FROM || at > span.to - length * EVEN ? null : Math.round(at);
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

/** What a row says, for a person who does not see its meters. */
export function limitsInWords(intl: IntlShape, account: LimitAccount): string {
	const [main] = account.parts;
	return intl.formatList(
		[
			formatWorkbenchAgentProvider(intl, account.agent),
			account.name,
			...(main?.windows ?? []).map((window) =>
				intl.formatMessage(workbenchMessages.sidebarLimitsUsed, {
					share: formatShare(intl, window.used),
					window: limitName(intl, window.minutes),
				}),
			),
		],
		{ style: 'narrow', type: 'conjunction' },
	);
}
