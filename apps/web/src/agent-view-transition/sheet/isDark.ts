import type { SheetColor } from './sheet-types';

/** Whether light shows on this ground, rather than shade. */
export function isDark([red, green, blue]: SheetColor): boolean {
	return (red + green + blue) / 3 < 0.4;
}
