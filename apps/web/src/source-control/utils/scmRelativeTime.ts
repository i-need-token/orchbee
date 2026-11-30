import type { IntlShape } from '@orchbee/i18n';

/** The units VS Code tells an age in, the longest first, with the seconds each holds. */
const UNITS = [
	['year', 365 * 86_400],
	['month', 30 * 86_400],
	['week', 7 * 86_400],
	['day', 86_400],
	['hour', 3600],
	['minute', 60],
	['second', 1],
] as const;

/** How long a time counts as now. */
const NOW_SECONDS = 30;

/** How long ago a time was as VS Code tells it, in its longest whole unit: `3 days ago`. */
export function scmRelativeTime(intl: IntlShape, timeMs: number, nowMs: number): string {
	const seconds = Math.round((timeMs - nowMs) / 1000);
	if (Math.abs(seconds) >= NOW_SECONDS) {
		for (const [unit, length] of UNITS) {
			const whole = Math.trunc(seconds / length);
			if (whole !== 0) return intl.formatRelativeTime(whole, unit);
		}
	}
	return intl.formatRelativeTime(0, 'second', { numeric: 'auto' });
}
