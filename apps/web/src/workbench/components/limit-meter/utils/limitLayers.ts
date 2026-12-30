import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';
import { isLimitScarce } from './isLimitScarce';
import { usedUpAt } from './usedUpAt';

/** A stretch of a gauge, drawn over those before it. */
export interface LimitLayer {
	/** Where it ends, from 0 to 1. All begin where the gauge does but the mark, which is at its end. */
	readonly to: number;
	/** Left; time gone by; used ahead of its time; used; used up; or the mark of what is almost so. */
	readonly tone: 'ahead' | 'mark' | 'rest' | 'time' | 'up' | 'used';
}

const REST: LimitLayer = { to: 1, tone: 'rest' };

/**
 * An allowance beside its time, which every gauge draws alike. Where less is used than time has gone
 * by, the time shows behind the use; where so much more is that it runs out early, what is ahead of
 * the time stands out. One that is almost used up has a mark at its end, for which its use makes room.
 */
export function limitLayers(
	window: Pick<UsageWindow, 'span' | 'told' | 'used'>,
	now: number,
): readonly LimitLayer[] {
	const { span, used } = window;
	if (used === null || used <= 0) return [REST, ...timeOf(span, now)];
	if (used >= 1) return [{ to: 1, tone: 'up' }];
	const use: LimitLayer = { to: used, tone: 'used' };
	if (isLimitScarce(used)) return [REST, use, { to: 1, tone: 'mark' }];
	const [time] = timeOf(span, now);
	if (time === undefined) return [REST, use];
	if (usedUpAt(window, now) !== null) {
		return [REST, { to: used, tone: 'ahead' }, { ...use, to: time.to }];
	}
	return time.to > used ? [REST, time, use] : [REST, use];
}

function timeOf(span: UsageWindow['span'], now: number): readonly LimitLayer[] {
	if (span === null || now <= span.from) return [];
	return [{ to: Math.min(1, (now - span.from) / (span.to - span.from)), tone: 'time' }];
}
