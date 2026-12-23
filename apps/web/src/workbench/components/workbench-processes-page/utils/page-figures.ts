import type { IntlShape } from '@orchbee/i18n';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MEGABYTE = 1024 ** 2;
const GIGABYTE = 1024 ** 3;

/** What stands where a figure is not known yet. */
const UNKNOWN = '–';

/** How long something has run, in its largest whole unit. */
export function formatRunningTime(intl: IntlShape, milliseconds: number): string {
	const units = [
		['day', DAY],
		['hour', HOUR],
		['minute', MINUTE],
		['second', SECOND],
	] as const;
	const [unit, size] = units.find(([, length]) => milliseconds >= length) ?? ['second', SECOND];
	return intl.formatNumber(Math.max(0, Math.floor(milliseconds / size)), {
		style: 'unit',
		unit,
		unitDisplay: 'short',
	});
}

/** Memory in gigabytes with one decimal, below one in whole megabytes. */
export function formatMemory(intl: IntlShape, bytes: number): string {
	const large = bytes >= GIGABYTE;
	return intl.formatNumber(bytes / (large ? GIGABYTE : MEGABYTE), {
		maximumFractionDigits: large ? 1 : 0,
		minimumFractionDigits: large ? 1 : 0,
		style: 'unit',
		unit: large ? 'gigabyte' : 'megabyte',
		unitDisplay: 'short',
	});
}

/**
 * A share of one core from tenths of a percent, with one decimal below ten percent; a dash before the
 * second reading, which the first share needs.
 */
export function formatProcessor(intl: IntlShape, tenths: number | null): string {
	if (tenths === null) return UNKNOWN;
	const decimals = tenths > 0 && tenths < 100 ? 1 : 0;
	return intl.formatNumber(tenths / 1_000, {
		maximumFractionDigits: decimals,
		minimumFractionDigits: decimals,
		style: 'percent',
	});
}
