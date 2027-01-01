import type { IntlShape } from '@orchbee/i18n';

/** When a quota resets: its time alone on the day of `now`, with its date on another. */
export function resetTime(intl: IntlShape, at: number, now: number): string {
	const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
	return sameDay
		? intl.formatTime(at, { hour: 'numeric', minute: '2-digit' })
		: intl.formatDate(at, { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short' });
}
