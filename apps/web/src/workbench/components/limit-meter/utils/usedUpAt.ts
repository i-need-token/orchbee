import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';

/** Too little of an allowance's time says nothing of the pace. */
const PACE_FROM = 0.1;
/** An allowance that would last until about its end is used evenly. */
const EVEN = 0.05;

/** When an allowance is used up if it goes on as it did, where that is well before it starts again. */
export function usedUpAt(
	{ span, used }: Pick<UsageWindow, 'span' | 'used'>,
	now: number,
): number | null {
	if (span === null || used === null || used === 0 || used >= 1) return null;
	const [gone, length] = [now - span.from, span.to - span.from];
	const at = span.from + gone / used;
	return gone < length * PACE_FROM || at > span.to - length * EVEN ? null : Math.round(at);
}
