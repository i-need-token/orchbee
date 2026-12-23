import type { WorkbenchProcessesView } from '../../../types/workbench-processes';
import { NO_HOLDERS, PORTS_ROOT, portRowsOf, type PortsItem } from './port-rows';
import {
	PROCESSES_ROOT,
	ProcessRows,
	processRowsOf,
	type ProcessesColumn,
	type ProcessesItem,
	type ProcessesSort,
} from './process-rows';
import { ProcessesPageList } from './ProcessesPageList';

interface ProcessesPageLook {
	/** What each category's filter field holds. */
	readonly filters: Readonly<Record<WorkbenchProcessesView, string>>;
	readonly sort: ProcessesSort;
}

/** The most memory first: what the category is opened for. */
const FIRST_LOOK: ProcessesPageLook = {
	filters: { ports: '', processes: '' },
	sort: { column: 'memory', descending: true },
};

/**
 * One page as this window shows it: its filters, its sorting, its folds and how far it scrolled, which
 * stay as the page moves between the floating window, a Tab and a Panel. Which category shows is the
 * page's own and the same in every window.
 */
export class ProcessesPageModel {
	readonly #listeners = new Set<() => void>();
	#look = FIRST_LOOK;
	readonly ports = new ProcessesPageList<PortsItem>({
		foldedAtFirst: ({ kind }) => kind === 'holders',
		passed: (item) => portRowsOf(item) !== null,
		root: PORTS_ROOT,
		rowsOf: portRowsOf,
	});
	readonly processes = new ProcessesPageList<ProcessesItem>({
		foldedAtFirst: () => true,
		passed: () => false,
		root: PROCESSES_ROOT,
		rowsOf: processRowsOf,
	});
	readonly processRows = new ProcessRows();

	readonly getSnapshot = (): ProcessesPageLook => this.#look;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Whether the group of what else holds a port is open, which is what has it read. */
	readonly othersOpen = (): boolean => !this.ports.folded(NO_HOLDERS);

	filter(view: WorkbenchProcessesView, text: string): void {
		this.#put({ ...this.#look, filters: { ...this.#look.filters, [view]: text } });
	}

	/** Sorts by a column, or the other way round where it does already. */
	sortBy(column: ProcessesColumn): void {
		const { sort } = this.#look;
		this.#put({
			...this.#look,
			sort: {
				column,
				// Names from the start of the alphabet, and figures from the largest.
				descending: column === sort.column ? !sort.descending : column !== 'name',
			},
		});
	}

	#put(look: ProcessesPageLook): void {
		this.#look = look;
		for (const listener of this.#listeners) listener();
	}
}
