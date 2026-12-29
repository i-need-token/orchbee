import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/** How the chart of the usage pages looks on this device. Losing the record only shows a curve again. */
const WORKBENCH_USAGE_CHART_STORAGE_KEY = 'orchbee:workbench:usage-chart:v1';
const StoredUsageChartSchema = z.strictObject({
	/** One curve through all times, or a bar for each. */
	form: z.enum(['bars', 'curve']),
});

export type WorkbenchUsageChart = Readonly<z.output<typeof StoredUsageChartSchema>>;

const DEFAULT_WORKBENCH_USAGE_CHART: WorkbenchUsageChart = { form: 'curve' };

/** What a person last chose on this device; a curve where they chose nothing or it cannot be read. */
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
