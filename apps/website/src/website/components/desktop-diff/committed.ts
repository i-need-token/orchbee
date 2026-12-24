import type { DiffLine } from './DesktopDiff';

/** The same file once its change is committed, with nothing left to tell apart. */
export function committed(lines: readonly DiffLine[]): readonly DiffLine[] {
	return lines
		.filter((line) => !line.startsWith('-'))
		.map((line): DiffLine => ` ${line.slice(1).replaceAll(/[⟦⟧]/gu, '')}`);
}
