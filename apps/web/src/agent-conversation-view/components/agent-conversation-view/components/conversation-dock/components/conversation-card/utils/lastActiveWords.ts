import { agentConversationNavigationMessages, type IntlShape } from '@orchbee/i18n';

import { messageTime } from '../../../../../utils/messageTime';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function startOfDay(time: number): number {
	return new Date(time).setHours(0, 0, 0, 0);
}

/**
 * How long before `now` something was, in words, by the days of the person's own calendar once it
 * was not today: `2 hours ago`, `yesterday`, `last week`.
 */
function agoInWords(intl: IntlShape, time: number, now: number): string {
	const tell = (count: number, unit: Intl.RelativeTimeFormatUnit): string =>
		intl.formatRelativeTime(-count, unit, { numeric: 'auto' });
	// A day in which the clocks change is an hour longer or shorter.
	const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY);
	if (days >= 365) return tell(Math.floor(days / 365), 'year');
	if (days >= 30) return tell(Math.floor(days / 30), 'month');
	if (days >= 7) return tell(Math.floor(days / 7), 'week');
	if (days >= 1) return tell(days, 'day');
	const age = now - time;
	if (age >= HOUR) return tell(Math.floor(age / HOUR), 'hour');
	return age >= MINUTE ? tell(Math.floor(age / MINUTE), 'minute') : tell(0, 'second');
}

/** When a conversation was last active: how long ago in words, and the time itself behind it. */
export function lastActiveWords(intl: IntlShape, time: number, now: number): string {
	return intl.formatMessage(agentConversationNavigationMessages.earlierLastActive, {
		ago: agoInWords(intl, time, now),
		time: messageTime(intl, time, startOfDay(now)),
	});
}
