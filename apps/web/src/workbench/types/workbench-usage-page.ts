import type { WorkbenchUsageChart } from '../../workbench-layout-storage';
import type { WorkbenchLimits } from './workbench-limits';
import type { WorkbenchMachineMark, WorkbenchOtherMachines } from './workbench-other-machines';
import type { UsageOutcome, UsageQuestion, WorkbenchPlacement } from './workbench-usage';

/**
 * What a usage page asks and names machines with: the same object while the page is in the window's
 * layout, whichever Panel shows it.
 */
export interface UsagePageSource {
	/** Asks one machine; rejects when the request fails as a whole. */
	readonly ask: (
		machine: WorkbenchPlacement,
		question: UsageQuestion,
		signal: AbortSignal,
	) => Promise<UsageOutcome>;
	/** How the window marks what is on a machine; null for what is on this computer. */
	readonly machineMark: (machine: WorkbenchPlacement) => WorkbenchMachineMark | null;
	/** The name a person knows the machine by now; the page is drawn again when one changes. */
	readonly machineName: (machine: WorkbenchPlacement) => string;
	/** The machines in the order they stand in everywhere, this computer first. */
	readonly machineOrder: () => readonly string[];
}

/** How a window's usage pages look, their charts first of all, which the device remembers. */
export interface UsageChartLook {
	readonly chart: WorkbenchUsageChart;
	readonly onChart: (chart: WorkbenchUsageChart) => void;
}

/** What the usage pages in a window share, whichever Panel shows one. */
export interface WorkbenchUsagePageHost extends UsageChartLook {
	/** Takes how the page with this content takes the keyboard, while it is in the window. */
	readonly bindFocus: (contentId: string, focus: () => void) => () => void;
	/** What the accounts may still use; absent where the person does not have Orchbee show it. */
	readonly limits: WorkbenchLimits | undefined;
	/** The saved machines, whose names a page draws. */
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly sourceOf: (contentId: string) => UsagePageSource;
}
