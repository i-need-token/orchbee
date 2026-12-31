import type { WorkbenchPlacement } from '../../../types/workbench-usage';
import { MINUTES_A_DAY } from './usage-clock';
import type { UsageTable } from './usage-table';
import { tokensByMember } from './usage-view';
import type { MachineReading } from './UsageReports';

/** A machine that something was used on, or that has not answered yet. */
export interface UsedMachine {
	readonly machine: WorkbenchPlacement;
	/** The tokens of the last month. */
	readonly recent: number;
}

const RECENT_MINUTES = 30 * MINUTES_A_DAY;

/**
 * The machines that anything was used on at any time, so that another time shown changes none of them,
 * in `order`; one that it does not name comes last. A machine that has not answered yet is among them,
 * so that the names stand there from the start and push nothing down when it does.
 */
export function usedMachines(
	readings: readonly MachineReading[],
	table: UsageTable,
	order: readonly string[],
	now: number,
): readonly UsedMachine[] {
	const tokens = (from: number): ReadonlyMap<string, number> => {
		const amounts = tokensByMember(table, 'machine', { from, to: Infinity });
		return new Map(table.members.machine.map(({ key }, place) => [key, amounts[place] ?? 0]));
	};
	const ever = tokens(0);
	const recent = tokens(now - RECENT_MINUTES);
	const placeOf = ({ machine }: UsedMachine): number => {
		const place = order.indexOf(machine);
		return place === -1 ? order.length : place;
	};
	return readings
		.filter(({ failure, machine, report }) =>
			report === null ? failure === null : (ever.get(machine) ?? 0) > 0,
		)
		.map(({ machine }) => ({ machine, recent: recent.get(machine) ?? 0 }))
		.sort((left, right) => placeOf(left) - placeOf(right));
}
