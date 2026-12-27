import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
} from '../../../../../types/workbench-other-machines';

/**
 * The machine a row's terminal or Workspace runs on where it is another than this computer, else null.
 * `levels` holds the mark of each level the row stands in, the row's own first: a level writes a mark
 * only where its machine differs from the level above, so the first mark names the machine.
 */
export function sidebarRowMachine(
	marks: WorkbenchMachineMarks | null,
	levels: readonly (WorkbenchMachineMark | undefined)[],
): WorkbenchMachineMark | null {
	const mark = levels.find((level) => level !== undefined);
	if (mark === undefined) return null;
	// This computer's mark has no color, as a machine no longer saved has none, and its own name.
	const here = marks?.machines['local'];
	return mark.color === null && mark.name === here?.name ? null : mark;
}
