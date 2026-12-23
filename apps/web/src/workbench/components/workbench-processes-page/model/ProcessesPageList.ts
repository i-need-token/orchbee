import { VirtualTreeModel } from '../../../../virtual-tree';

interface ProcessesPageListOptions<Item> {
	/** Whether the keyboard coming from the filter passes a row, as a heading that does nothing itself. */
	readonly passed: (item: Item) => boolean;
	/** Whether a group starts folded, until the person turns it. */
	readonly foldedAtFirst: (item: Item) => boolean;
	/** Stands for the whole list, which has no row of its own. */
	readonly root: Item;
	/** The rows of a group, which can be folded; null for a row that is none. */
	readonly rowsOf: (item: Item) => readonly Item[] | null;
}

interface KnownRow<Item> {
	readonly item: Item;
	/** All the row says, to tell whether the next report says the same. */
	readonly said: string;
}

/**
 * One of the page's two lists, of rows that are plain data. A group keeps the fold the person gave it
 * as it comes and goes. What a filter finds shows in a list of its own, whose groups all show their
 * rows, so that clearing the filter finds the whole list as the person left it.
 */
export class ProcessesPageList<Item extends { readonly key: string }> {
	readonly #all: VirtualTreeModel<string, Item>;
	readonly #foldedAtFirst: (item: Item) => boolean;
	/** The groups the person turned, by whether they left them folded. */
	readonly #folds = new Map<string, boolean>();
	readonly #found: VirtualTreeModel<string, Item>;
	/** The rows as they were last read, and as they were read before. */
	#known = new Map<string, KnownRow<Item>>();
	#knownBefore: ReadonlyMap<string, KnownRow<Item>> = new Map();
	readonly #listeners = new Set<() => void>();
	readonly #passed: (item: Item) => boolean;
	#rows: readonly Item[] = [];

	constructor({ foldedAtFirst, passed, root, rowsOf }: ProcessesPageListOptions<Item>) {
		this.#foldedAtFirst = foldedAtFirst;
		this.#passed = passed;
		const listed = (expandedByDefault: (item: Item) => boolean): VirtualTreeModel<string, Item> =>
			new VirtualTreeModel<string, Item>({
				expandedByDefault,
				input: root,
				source: {
					children: (item) =>
						(item === root ? this.#rows : (rowsOf(item) ?? [])).map((row) => this.#keep(row)),
					hasChildren: (item) => rowsOf(item) !== null,
					key: ({ key }) => key,
				},
			});
		this.#all = listed((item) => !this.folded(item));
		this.#found = listed(() => true);
		this.#all.subscribe((event) => {
			if (event.kind !== 'collapse' || event.key === null) return;
			this.#folds.set(event.key, event.collapsed);
			for (const listener of this.#listeners) listener();
		});
	}

	/** Whether the person left a group folded, or it starts so. */
	readonly folded = (item: Item): boolean => this.#folds.get(item.key) ?? this.#foldedAtFirst(item);

	/** Hears the person fold a group or open one. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The list to draw: what a filter found, or all of it. */
	tree(filtered: boolean): VirtualTreeModel<string, Item> {
		return filtered ? this.#found : this.#all;
	}

	/** Chooses the first row that does something, for the keyboard that comes from the filter. */
	enter(filtered: boolean): void {
		const tree = this.tree(filtered);
		for (let index = 0; index < tree.rowCount; index += 1) {
			const { element, key } = tree.rowAt(index);
			if (!this.#passed(element)) {
				tree.setFocus(key);
				return;
			}
		}
	}

	show(rows: readonly Item[], filtered: boolean): void {
		this.#rows = rows;
		this.#knownBefore = this.#known;
		this.#known = new Map();
		void this.tree(filtered).refresh(null, { recursive: true });
	}

	/** The very row shown before where it says the same, which is then not drawn again. */
	#keep(item: Item): Item {
		const said = JSON.stringify(item);
		const before = this.#known.get(item.key) ?? this.#knownBefore.get(item.key);
		const row = before?.said === said ? before : { item, said };
		this.#known.set(item.key, row);
		return row.item;
	}
}
