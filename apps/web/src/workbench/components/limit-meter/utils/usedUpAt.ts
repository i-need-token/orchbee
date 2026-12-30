import { MINUTES_A_DAY } from '../../workbench-usage-page/model/usage-clock';
import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';

/** Too little of an allowance's time says nothing of the pace. */
const PACE_FROM = 0.1;
/** What was said longer ago than this share of an allowance's time, or than a day, says no pace. */
const PACE_HOLDS = 0.1;
/** An allowance that would last until about its end is used evenly. */
const EVEN = 0.05;

/** When an allowance is used up if it goes on as it did, where that is well before it starts again. */
export function usedUpAt(
	{ span, told, used }: Pick<UsageWindow, 'span' | 'told' | 'used'>,
	now: number,
): number | null {
	if (span === null || used === null || used === 0 || used >= 1) return null;
	const [gone, length] = [now - span.from, span.to - span.from];
	if (told !== null && now - told > Math.min(length * PACE_HOLDS, MINUTES_A_DAY)) return null;
	const at = span.from + gone / used;
	return gone < length * PACE_FROM || at > span.to - length * EVEN ? null : Math.round(at);
}
