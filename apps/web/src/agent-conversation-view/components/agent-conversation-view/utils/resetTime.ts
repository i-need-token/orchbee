import type { IntlShape } from '@orchbee/i18n';

/**
 * When a quota resets: its time alone on the day of `now`, with its date on another, and which of
 * the two it is, for words that differ when a date follows them.
 */
export function resetTime(
	intl: IntlShape,
	at: number,
	now: number,
): { readonly day: 'other' | 'today'; readonly time: string } {
	return new Date(at).toDateString() === new Date(now).toDateString()
		? { day: 'today', time: intl.formatTime(at, { hour: 'numeric', minute: '2-digit' }) }
		: {
				day: 'other',
				time: intl.formatDate(at, {
					day: 'numeric',
					hour: 'numeric',
					minute: '2-digit',
					month: 'short',
				}),
			};
}
