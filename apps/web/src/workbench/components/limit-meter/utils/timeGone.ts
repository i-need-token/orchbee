import type { UsageWindow } from '../../workbench-usage-page/model/usageAccounts';

/**
 * How much of an allowance's time is gone, from 0 to 1, where every gauge has a line; null where that
 * is not known.
 */
export function timeGone(span: UsageWindow['span'], now: number): number | null {
	if (span === null || now <= span.from) return null;
	return Math.min(1, (now - span.from) / (span.to - span.from));
}
