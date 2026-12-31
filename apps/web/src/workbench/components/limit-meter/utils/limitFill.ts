import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';
import { isLimitScarce } from './isLimitScarce';
import { usedUpAt } from './usedUpAt';

/** The used part of a gauge, from its beginning on. */
export interface LimitFill {
	/** Where it ends, from 0 to 1. */
	readonly to: number;
	/** Used; so fast that it runs out early; or so much that little is left. */
	readonly tone: 'ahead' | 'scarce' | 'used';
}

/** What every gauge of an allowance is filled with alike; null where nothing of it is used. */
export function limitFill(
	window: Pick<UsageWindow, 'span' | 'told' | 'used'>,
	now: number,
): LimitFill | null {
	const { used } = window;
	if (used === null || used <= 0) return null;
	const to = Math.min(1, used);
	if (isLimitScarce(used)) return { to, tone: 'scarce' };
	return { to, tone: usedUpAt(window, now) === null ? 'used' : 'ahead' };
}
