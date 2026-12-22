import type { PageAge } from '../types/page-layout';

const AGE = /^(?:just now|(\d+)([dhm]) ago)$/u;
const UNITS = { d: 'day', h: 'hour', m: 'minute' } as const;

/** How long ago something was, as Antigravity CLI's pages say it; null for anything else. */
export function pageAge(said: string): PageAge | null {
	const age = AGE.exec(said);
	if (age === null) return null;
	const [, count, unit] = age;
	return unit === 'd' || unit === 'h' || unit === 'm'
		? { count: Number(count), unit: UNITS[unit] }
		: { count: 0, unit: 'second' };
}
