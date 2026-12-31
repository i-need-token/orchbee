import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * How the usage pages look on this device: their chart, and the lists below it. Losing the record only
 * shows bars and folds the lists again.
 */
const WORKBENCH_USAGE_CHART_STORAGE_KEY = 'orchbee:workbench:usage-chart:v1';
const StoredUsageChartSchema = z.strictObject({
	/** Whether the lists that few people look at every day are open. */
	breakdowns: z.boolean(),
	/** One curve through all times, a bar for each, or thin lines that are finer than those. */
	form: z.enum(['bars', 'curve', 'hairs']),
});

export type WorkbenchUsageChart = Readonly<z.output<typeof StoredUsageChartSchema>>;

const DEFAULT_WORKBENCH_USAGE_CHART: WorkbenchUsageChart = { breakdowns: false, form: 'hairs' };

/** What a person last chose on this device; the usual look where that is nothing or cannot be read. */
export function readWorkbenchUsageChart(storage?: WorkbenchLayoutStorage): WorkbenchUsageChart {
	if (storage === undefined) return DEFAULT_WORKBENCH_USAGE_CHART;

	try {
		const serializedValue = storage.getItem(WORKBENCH_USAGE_CHART_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_USAGE_CHART;
		const result = StoredUsageChartSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_USAGE_CHART;
	} catch {
		return DEFAULT_WORKBENCH_USAGE_CHART;
	}
}

export function writeWorkbenchUsageChart(
	storage: WorkbenchLayoutStorage | undefined,
	chart: WorkbenchUsageChart,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_USAGE_CHART_STORAGE_KEY, JSON.stringify(chart));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
