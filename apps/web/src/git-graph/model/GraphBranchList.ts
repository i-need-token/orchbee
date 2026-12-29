import { VirtualTreeModel } from '../../virtual-tree';
import type { GraphBranchItem } from './graphBranches';

/** What the list's tree holds; the root has no row of its own. */
export type GraphBranchTreeItem = GraphBranchItem | { readonly key: 'root'; readonly kind: 'root' };

/** What a person made of the list. */
interface GraphBranchListState {
	/** What is typed into its field, which everything it shows has in its name. */
	readonly filter: string;
	/** Whether it is open over a graph too narrow to have it beside. */
	readonly over: boolean;
	/** The groups shown whole, by key. */
	readonly whole: ReadonlySet<string>;
}

const ROOT: GraphBranchTreeItem = { key: 'root', kind: 'root' };
const NO_ITEMS: readonly GraphBranchItem[] = [];

/**
 * The list of branches, which keeps its folded groups, its focus, its place and what was typed while
 * its view is away. A group stays folded while a filter leaves nothing of it.
 */
export class GraphBranchList {
	readonly #folded = new Set<string>();
	#items: readonly GraphBranchItem[] = NO_ITEMS;
	readonly #listeners = new Set<() => void>();
	#state: GraphBranchListState = { filter: '', over: false, whole: new Set() };
	public readonly tree = new VirtualTreeModel<string, GraphBranchTreeItem>({
		expandedByDefault: ({ key }) => !this.#folded.has(key),
		input: ROOT,
		source: {
			children: (item) => {
				if (item.kind === 'root') return this.#items;
				return item.kind === 'group' ? item.items : NO_ITEMS;
			},
			hasChildren: ({ kind }) => kind === 'group',
			key: ({ key }) => key,
		},
	});

	public constructor() {
		this.tree.subscribe((event) => {
			if (event.kind !== 'collapse') return;
			for (const key of event.key === null ? this.#items.map((item) => item.key) : [event.key]) {
				if (event.collapsed) this.#folded.add(key);
				else this.#folded.delete(key);
			}
		});
	}

	public readonly state = (): GraphBranchListState => this.#state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	public change(change: Partial<GraphBranchListState>): void {
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}

	public show(items: readonly GraphBranchItem[]): void {
		if (items === this.#items) return;
		this.#items = items;
		void this.tree.refresh(null, { recursive: true });
	}

	public dispose(): void {
		this.tree.dispose();
		this.#listeners.clear();
	}
}
