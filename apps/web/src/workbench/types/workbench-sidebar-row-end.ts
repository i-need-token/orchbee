import type { WorkbenchSidebarRowEnd } from '../../workbench-layout-storage';

/** One choice for the whole list: what its Agent rows and its Workspace rows show at their end. */
export interface WorkbenchSidebarRowEndChoice {
	readonly shown: WorkbenchSidebarRowEnd;
	/** Has every row of that part's kind show it, or no longer. */
	readonly toggle: (part: keyof WorkbenchSidebarRowEnd) => void;
}
