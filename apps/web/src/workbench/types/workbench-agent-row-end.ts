import type { WorkbenchAgentRowEnd } from '../../workbench-layout-storage';

/** One choice for the whole list: what each of its Agent rows shows at its end. */
export interface WorkbenchAgentRowEndChoice {
	readonly shown: WorkbenchAgentRowEnd;
	/** Has every row show that part, or no longer. */
	readonly toggle: (part: keyof WorkbenchAgentRowEnd) => void;
}
