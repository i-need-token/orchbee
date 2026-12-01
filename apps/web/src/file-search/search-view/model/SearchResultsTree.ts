import { VirtualTreeModel } from '../../../virtual-tree';
import {
	textSearchRowId,
	type FileTextSearch,
	type TextSearchGroup,
	type TextSearchPlace,
} from '../../text-search';
import type {
	SearchResultsLayout,
	SearchTreeItem,
	SearchTreeMatch,
	SearchTreeRow,
} from '../types/search-tree-item';
import { searchTreeChildren } from '../utils/searchTreeChildren';
import { searchTreeItems } from '../utils/searchTreeItems';
import { searchTreeKey } from '../utils/searchTreeKey';
import { searchTreeOrder, type SearchOrderedRow } from '../utils/searchTreeOrder';

const INPUT: SearchTreeItem = { kind: 'input' };

/**
 * A search's results as VS Code's Search view shows them, in its list or its tree, everything expanded
 * as its `alwaysExpand` default has them. Each search starts a tree of its own, without the focus,
 * selection and collapsed rows of the one before, as VS Code's view gives its tree a new input; its
 * rows follow the results as they stream in, whether or not the view shows them.
 */
export class SearchResultsTree {
	readonly #listeners = new Set<() => void>();
	readonly #search: FileTextSearch;
	readonly #unsubscribe: () => void;
	#groups: readonly TextSearchGroup[];
	#items: readonly SearchTreeRow[];
	#layout: SearchResultsLayout;
	#model: VirtualTreeModel<string, SearchTreeItem>;
	#serial: number;

	constructor(search: FileTextSearch, layout: SearchResultsLayout) {
		const { groups, serial } = search.state;
		this.#groups = groups;
		this.#layout = layout;
		this.#search = search;
		this.#serial = serial;
		this.#items = this.#list();
		this.#model = this.#build();
		this.#unsubscribe = search.subscribe(() => this.#follow());
	}

	get layout(): SearchResultsLayout {
		return this.#layout;
	}

	/** The results' rows in the tree's order, collapsed ones' too. */
	get rows(): readonly SearchOrderedRow[] {
		return [...searchTreeOrder(this.#items)];
	}

	/** The tree of the latest search. */
	get model(): VirtualTreeModel<string, SearchTreeItem> {
		return this.#model;
	}

	/** Calls `listener` as a search starts another tree; the returned function stops following. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Shows the results in VS Code's list or tree, with the focus and the selection kept. */
	setLayout(layout: SearchResultsLayout): void {
		if (layout === this.#layout) return;
		this.#layout = layout;
		this.#items = this.#list();
		void this.#model.refresh(null, { recursive: true });
	}

	/**
	 * Focuses, selects and reveals the match after or before the first selected row, as VS Code's
	 * Focus Next and Previous Search Result do: past the ends to the other one, and expanding the
	 * collapsed rows on its way. Answers the match; null without any.
	 */
	selectMatch(direction: 'next' | 'previous'): SearchTreeMatch | null {
		const found = direction === 'next' ? this.#nextMatch() : this.#previousMatch();
		if (found !== null) this.#select(searchTreeKey(found));
		return found;
	}

	/**
	 * Focuses, selects and reveals the row of a place in the results, and answers it; null while they
	 * do not show it.
	 */
	selectPlace({ file, row }: TextSearchPlace): SearchTreeRow | null {
		for (const { item, key } of searchTreeOrder(this.#items)) {
			const there =
				item.kind === 'match'
					? item.file.key === file && textSearchRowId(item.match) === row
					: item.kind === 'file' && row === null && item.file.key === file;
			if (!there) continue;
			if (this.#model.indexOf(key) < 0) return null;
			this.#select(key);
			return item;
		}
		return null;
	}

	dispose(): void {
		this.#unsubscribe();
		this.#listeners.clear();
		this.#model.dispose();
	}

	#select(key: string): void {
		const model = this.#model;
		model.setFocus(key);
		model.setAnchor(key);
		model.setSelection([key]);
		model.reveal(key);
	}

	#build(): VirtualTreeModel<string, SearchTreeItem> {
		const model = new VirtualTreeModel<string, SearchTreeItem>({
			compressed: false,
			expandedByDefault: () => true,
			input: INPUT,
			source: {
				children: (item) => (item.kind === 'input' ? this.#items : searchTreeChildren(item)),
				hasChildren: (item) => item.kind !== 'match',
				key: searchTreeKey,
			},
		});
		void model.refresh(null, { recursive: true });
		return model;
	}

	#follow(): void {
		const { groups, serial } = this.#search.state;
		const regrouped = groups !== this.#groups;
		if (regrouped) {
			this.#groups = groups;
			this.#items = this.#list();
		}
		if (serial !== this.#serial) {
			this.#serial = serial;
			const previous = this.#model;
			this.#model = this.#build();
			for (const listener of this.#listeners) listener();
			previous.dispose();
		} else if (regrouped) {
			void this.#model.refresh(null, { recursive: true });
		}
	}

	/** The results' top rows; none before the search told the Workspace's path rules, when it has none. */
	#list(): readonly SearchTreeRow[] {
		const { rules } = this.#search;
		return rules === null ? [] : searchTreeItems(this.#groups, this.#layout, rules);
	}

	/** The first selected row's place, or -1 while none shows selected. */
	#selectedIndex(): number {
		const shown = [...this.#model.selection]
			.map((key) => this.#model.indexOf(key))
			.filter((index) => index >= 0);
		return shown.length === 0 ? -1 : Math.min(...shown);
	}

	// The rows' children are at hand, so an expanded row shows them at once.

	#nextMatch(): SearchTreeMatch | null {
		const model = this.#model;
		const selected = this.#selectedIndex();
		if (selected >= 0) void model.expand(model.rowAt(selected).key);
		let index = selected + 1 < model.rowCount ? selected + 1 : 0;
		for (; index < model.rowCount; index += 1) {
			const { element, key } = model.rowAt(index);
			if (element.kind === 'match') return element;
			void model.expand(key);
		}
		return null;
	}

	#previousMatch(): SearchTreeMatch | null {
		const model = this.#model;
		const selected = this.#selectedIndex();
		let index = selected > 0 ? selected - 1 : model.rowCount - 1;
		let wrapped = selected <= 0;
		while (index >= 0) {
			const row = model.rowAt(index);
			if (row.element.kind === 'match') return row.element;
			if (row.collapsed) {
				void model.expand(row.key);
				index += row.visibleDescendantCount;
			} else if (index > 0) {
				index -= 1;
			} else if (wrapped) {
				return null;
			} else {
				wrapped = true;
				index = model.rowCount - 1;
			}
		}
		return null;
	}
}
