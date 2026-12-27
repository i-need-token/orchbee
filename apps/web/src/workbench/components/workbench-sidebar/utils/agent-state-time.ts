import type { IntlShape } from '@orchbee/i18n';

const MINUTE = 60_000;

type TimeUnit = 'day' | 'hour' | 'minute';

/**
 * A unit as English shortens it, `12m`, `2h` and `3d`. Every language shows this form, which reads at
 * a glance beside the state's word.
 */
function shortForm(unit: TimeUnit): Intl.NumberFormat {
	return new Intl.NumberFormat('en-US', { style: 'unit', unit, unitDisplay: 'narrow' });
}

/** The units a time is said in, largest first, with their lengths in milliseconds. */
const UNITS = [
	{ length: 24 * 60 * MINUTE, short: shortForm('day'), unit: 'day' },
	{ length: 60 * MINUTE, short: shortForm('hour'), unit: 'hour' },
	{ length: MINUTE, short: shortForm('minute'), unit: 'minute' },
] as const;

/** The largest unit `milliseconds` fills at least once; none for the first minute, when the state itself is the news. */
function largestUnit(milliseconds: number): (typeof UNITS)[number] | undefined {
	return UNITS.find(({ length }) => milliseconds >= length);
}

/** How long a state has lasted in its largest whole unit, in the short form; empty for the first minute. */
export function formatAgentStateTimeShort(milliseconds: number): string {
	const found = largestUnit(milliseconds);
	return found === undefined ? '' : found.short.format(Math.floor(milliseconds / found.length));
}

/** The same time in the words of the person's language, which a screen reader says. */
export function formatAgentStateTimeWords(intl: IntlShape, milliseconds: number): string {
	const found = largestUnit(milliseconds);
	if (found === undefined) return '';
	return intl.formatNumber(Math.floor(milliseconds / found.length), {
		style: 'unit',
		unit: found.unit,
		unitDisplay: 'long',
	});
}
