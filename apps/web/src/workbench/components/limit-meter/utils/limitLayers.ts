import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';
import { isLimitScarce } from './isLimitScarce';
import { timeGone } from './timeGone';
import { usedUpAt } from './usedUpAt';

/** A stretch of a gauge, drawn over those before it. */
export interface LimitLayer {
	/** Where it ends, from 0 to 1. All begin where the gauge does but the mark, which is at its end. */
	readonly to: number;
	/** Left; used ahead of its time; used; used up; or the mark of what is almost so. */
	readonly tone: 'ahead' | 'mark' | 'rest' | 'up' | 'used';
}

const REST: LimitLayer = { to: 1, tone: 'rest' };

/**
 * What an allowance's gauge is filled with, which every gauge draws alike below the line of its time.
 * Where so much is used that it runs out early, what is past the line stands out. One that is almost
 * used up has a mark at its end, for which its use makes room.
 */
export function limitLayers(
	window: Pick<UsageWindow, 'span' | 'told' | 'used'>,
	now: number,
): readonly LimitLayer[] {
	const { span, used } = window;
	if (used === null || used <= 0) return [REST];
	if (used >= 1) return [{ to: 1, tone: 'up' }];
	const use: LimitLayer = { to: used, tone: 'used' };
	if (isLimitScarce(used)) return [REST, use, { to: 1, tone: 'mark' }];
	const gone = timeGone(span, now);
	return gone === null || usedUpAt(window, now) === null
		? [REST, use]
		: [REST, { to: used, tone: 'ahead' }, { ...use, to: gone }];
}
