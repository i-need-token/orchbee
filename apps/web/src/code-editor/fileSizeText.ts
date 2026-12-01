import { codeEditorMessages, type IntlShape } from '@orchbee/i18n';

const UNITS = ['b', 'kb', 'mb', 'gb', 'tb'] as const;
const UNIT = 1024;

/** A file's size as VS Code writes it: whole bytes, then two decimals of a KB of 1,024 up to a TB. */
export function fileSizeText(intl: IntlShape, bytes: number): string {
	let size = bytes;
	let unit = 0;
	while (size >= UNIT && unit < UNITS.length - 1) {
		size /= UNIT;
		unit += 1;
	}
	const digits = unit === 0 ? 0 : 2;
	return intl.formatMessage(codeEditorMessages.fileSize, {
		size: intl.formatNumber(size, {
			maximumFractionDigits: digits,
			minimumFractionDigits: digits,
			useGrouping: false,
		}),
		unit: UNITS[unit] ?? 'tb',
	});
}
