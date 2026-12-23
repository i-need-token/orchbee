import type { WorkbenchMachineMark } from '../../../types/workbench-other-machines';
import type {
	WorkbenchProcess,
	WorkbenchProcessesReport,
} from '../../../types/workbench-processes';
import { commandBeside } from '../utils/commandBeside';
import { matchesFilter, type PageFilter } from './page-filter';
import type { PageMachines } from './page-machines';
import type { PageTerminal } from './pageTerminals';
import { SteadyOrder } from './SteadyOrder';

/** What the processes are sorted by. */
export type ProcessesColumn = 'memory' | 'name' | 'processor' | 'time';

export interface ProcessesSort {
	readonly column: ProcessesColumn;
	readonly descending: boolean;
}

/** A process as its row says it. */
export interface ProcessItem {
	readonly command: string;
	readonly key: string;
	readonly kind: 'process';
	readonly machine: string;
	readonly process: WorkbenchProcess;
	readonly stale: boolean;
	readonly terminal: PageTerminal;
}

/** A terminal, with what all its processes use together. */
export interface TerminalItem {
	readonly key: string;
	readonly kind: 'terminal';
	readonly machine: string;
	/** The machine, where it is not this computer. */
	readonly mark: WorkbenchMachineMark | null;
	readonly memory: number;
	/** In tenths of a percent of one core; null before the second reading. */
	readonly processor: number | null;
	readonly rows: readonly ProcessItem[];
	readonly stale: boolean;
	/** When the first of its processes started. */
	readonly startedAt: number;
	readonly terminal: PageTerminal;
}

export type ProcessesItem = ProcessItem | TerminalItem | typeof PROCESSES_ROOT;

export const PROCESSES_ROOT = { key: '', kind: 'root' } as const;

interface ProcessRowsInput {
	readonly filter: PageFilter | null;
	/** Whether the rows keep their places, as while the pointer moves over them. */
	readonly held: boolean;
	readonly machines: PageMachines;
	readonly report: WorkbenchProcessesReport;
	readonly sort: ProcessesSort;
	readonly terminals: ReadonlyMap<string, PageTerminal>;
}

export function processRowsOf(item: ProcessesItem): readonly ProcessesItem[] | null {
	return item.kind === 'terminal' ? item.rows : null;
}

/**
 * The terminals with their processes, sorted by one column: the terminals by what all of a terminal's
 * processes come to, and each one's processes among themselves.
 */
export class ProcessRows {
	#column: ProcessesColumn | null = null;
	readonly #processes = new Map<string, SteadyOrder>();
	readonly #terminals = new SteadyOrder();

	read({
		filter,
		held,
		machines,
		report,
		sort,
		terminals,
	}: ProcessRowsInput): readonly TerminalItem[] {
		if (sort.column !== this.#column) {
			this.#column = sort.column;
			this.#terminals.reset();
			this.#processes.clear();
		}
		const order = { descending: sort.descending, held };
		const listed: { item: TerminalItem; key: string; value: number | string | null }[] = [];
		const present = new Set<string>();
		for (const { machine, presentationId, processes } of report.terminals) {
			const terminal = terminals.get(presentationId);
			if (terminal === undefined || processes.length === 0) continue;
			const { name, workspaceName } = terminal;
			const stale = machines.away(machine);
			// A terminal the filter names shows whole; otherwise the processes it finds.
			const whole = matchesFilter(filter, {
				numbers: [],
				texts: [name, workspaceName, machines.nameOf(machine)],
			});
			const found = whole
				? processes
				: processes.filter(({ command, ports = [], process, program }) =>
						matchesFilter(filter, { numbers: [process.pid, ...ports], texts: [program, command] }),
					);
			if (found.length === 0) continue;
			present.add(presentationId);
			let own = this.#processes.get(presentationId);
			if (own === undefined) {
				own = new SteadyOrder();
				this.#processes.set(presentationId, own);
			}
			const rows = own
				.sort(
					found.map((process) => ({
						item: {
							command: commandBeside(process.program, process.command),
							key: `process ${machine} ${process.process.pid} ${process.process.created}`,
							kind: 'process',
							machine,
							process,
							stale,
							terminal,
						} satisfies ProcessItem,
						key: `${process.process.pid} ${process.process.created}`,
						value: valueOf(sort.column, { ...process, name: process.program }),
					})),
					order,
				)
				.map(({ item }) => item);
			const measured = processes.flatMap(({ processor }) =>
				processor === null ? [] : [processor],
			);
			const item: TerminalItem = {
				key: `terminal ${presentationId}`,
				kind: 'terminal',
				machine,
				mark: machines.mark(machine),
				memory: processes.reduce((sum, { memory }) => sum + memory, 0),
				processor:
					measured.length === 0 ? null : measured.reduce((sum, processor) => sum + processor, 0),
				rows,
				stale,
				startedAt: Math.min(...processes.map(({ startedAt }) => startedAt)),
				terminal,
			};
			listed.push({ item, key: item.key, value: valueOf(sort.column, { ...item, name }) });
		}
		for (const presentationId of this.#processes.keys()) {
			if (!present.has(presentationId)) this.#processes.delete(presentationId);
		}
		return this.#terminals.sort(listed, order).map(({ item }) => item);
	}
}

/** What a row is sorted by; one that started earlier has run longer. */
function valueOf(
	column: ProcessesColumn,
	row: {
		readonly memory: number;
		readonly name: string;
		readonly processor: number | null;
		readonly startedAt: number;
	},
): number | string | null {
	switch (column) {
		case 'memory':
			return row.memory;
		case 'name':
			return row.name;
		case 'processor':
			return row.processor;
		case 'time':
			return -row.startedAt;
	}
}
