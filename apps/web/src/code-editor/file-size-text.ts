import { codeEditorMessages, type IntlShape } from '@orchbee/i18n';

const UNITS = ['b', 'kb', 'mb', 'gb', 'tb'] as const;
const UNIT = 1024;

/** Bytes as a number of the largest unit of 1,024 they fill, up to a TB. */
function inUnits(bytes: number): { readonly size: number; readonly unit: (typeof UNITS)[number] } {
	let size = bytes;
	let unit = 0;
	while (size >= UNIT && unit < UNITS.length - 1) {
		size /= UNIT;
		unit += 1;
	}
	return { size, unit: UNITS[unit] ?? 'tb' };
}

/** A file's size as VS Code writes it: whole bytes, then two decimals of a KB of 1,024 up to a TB. */
export function fileSizeText(intl: IntlShape, bytes: number): string {
	const { size, unit } = inUnits(bytes);
	const digits = unit === 'b' ? 0 : 2;
	return intl.formatMessage(codeEditorMessages.fileSize, {
		size: intl.formatNumber(size, {
			maximumFractionDigits: digits,
			minimumFractionDigits: digits,
			useGrouping: false,
		}),
		unit,
	});
}

/** A file's size for a glance: one decimal at most, apart from its unit. */
export function shortFileSizeText(intl: IntlShape, bytes: number): string {
	const { size, unit } = inUnits(bytes);
	return intl.formatMessage(codeEditorMessages.fileSizeShort, {
		size: intl.formatNumber(size, { maximumFractionDigits: 1, useGrouping: false }),
		unit,
	});
}
