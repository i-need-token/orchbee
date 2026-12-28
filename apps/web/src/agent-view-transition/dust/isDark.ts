import type { DustColor } from './dust-types';

/** Whether light shows on this ground, rather than shade. */
export function isDark([red, green, blue]: DustColor): boolean {
	return (red + green + blue) / 3 < 0.4;
}
