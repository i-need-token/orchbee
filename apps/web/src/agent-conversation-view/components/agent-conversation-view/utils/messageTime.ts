import type { IntlShape } from '@orchbee/i18n';

/**
 * When a message was sent, as the line under it says: its time alone today, its date before the time
 * on another day, as "Dec 17, 3:18 AM", and its year too in another year. `today` is the start of
 * the day it is now.
 */
export function messageTime(intl: IntlShape, time: number, today: number): string {
	if (new Date(time).setHours(0, 0, 0, 0) === today) {
		return intl.formatTime(time, { hour: 'numeric', minute: '2-digit' });
	}
	const sameYear = new Date(time).getFullYear() === new Date(today).getFullYear();
	return intl.formatDate(time, {
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		month: 'short',
		...(sameYear ? {} : { year: 'numeric' }),
	});
}
