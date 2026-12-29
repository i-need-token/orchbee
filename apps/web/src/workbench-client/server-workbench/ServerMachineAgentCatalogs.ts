import type {
	WorkbenchAgentCatalogSnapshot,
	WorkbenchAgentCatalogSource,
	WorkbenchMachineAgentCatalogs,
} from '../../workbench';
import { notifyEachListener } from '../contained-client-fault';
import { ServerAgentCatalog, type ServerAgentCatalogOptions } from './ServerAgentCatalog';

/**
 * The Agent catalogs of the Session's other machines, each over a stream of its own from the first
 * time something in this window asks for that machine's. A machine that is away has none until it
 * serves: only a refresh reaches it.
 */
export class ServerMachineAgentCatalogs implements WorkbenchMachineAgentCatalogs {
	readonly #catalogs = new Map<string, ServerAgentCatalog>();
	readonly #listeners = new Set<() => void>();
	readonly #options: Omit<ServerAgentCatalogOptions, 'machine'>;
	#snapshot: ReadonlyMap<string, WorkbenchAgentCatalogSnapshot> = new Map();

	constructor(options: Omit<ServerAgentCatalogOptions, 'machine'>) {
		this.#options = options;
	}

	getSnapshot = (): ReadonlyMap<string, WorkbenchAgentCatalogSnapshot> => this.#snapshot;

	on = (machine: string): WorkbenchAgentCatalogSource => {
		const known = this.#catalogs.get(machine);
		if (known !== undefined) return known;
		const catalog = new ServerAgentCatalog({ ...this.#options, machine });
		this.#catalogs.set(machine, catalog);
		catalog.subscribe(() => {
			const snapshot = catalog.getSnapshot();
			if (snapshot === null) return;
			this.#snapshot = new Map([...this.#snapshot, [machine, snapshot]]);
			notifyEachListener(this.#listeners, 'source-listener', (listener) => listener());
		});
		return catalog;
	};

	subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	dispose(): void {
		for (const catalog of this.#catalogs.values()) catalog.dispose();
		this.#listeners.clear();
	}
}
