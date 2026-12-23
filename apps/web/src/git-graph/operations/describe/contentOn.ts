import { isContentIn } from '../facts/isContentIn';
import type { GraphReads } from '../GraphReads';

/**
 * Whether what a branch changed up to `tip` since it left `base` is the same at another commit, as
 * after a squash merge.
 */
export function contentOn(
	reads: Pick<GraphReads, 'compare'>,
	{ base, there, tip }: { readonly base: string; readonly there: string; readonly tip: string },
): 'missing' | 'reading' | 'there' {
	const changed = reads.compare(base, tip);
	const differs = reads.compare(there, tip);
	if (changed.kind === 'reading' || differs.kind === 'reading') return 'reading';
	return changed.kind === 'read' &&
		differs.kind === 'read' &&
		isContentIn(changed.value, differs.value)
		? 'there'
		: 'missing';
}
