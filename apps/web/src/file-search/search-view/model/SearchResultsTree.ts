import { VirtualTreeModel } from '../../../virtual-tree';
import type { FileTextSearch, TextSearchGroup } from '../../text-search';
import type { SearchTreeItem, SearchTreeMatch } from '../types/search-tree-item';
import { searchTreeKey } from '../utils/searchTreeKey';

const INPUT: SearchTreeItem = { kind: 'input' };

/**
 * VS Code's results tree: the files of the one place the results lie in, or a row for each folder
 * searched and for Other files when they lie in more than one, then each file's matches.
 */
function childrenOf(
	item: SearchTreeItem,
	groups: readonly TextSearchGroup[],
): readonly SearchTreeItem[] {
	switch (item.kind) {
		case 'input': {
			const [only] = groups;
			if (groups.length === 1 && only !== undefined) {
				return only.files.map((file) => ({ file, kind: 'file' }));
			}
			return groups.map((group) => ({ group, kind: 'group' }));
		}
		case 'group':
			return item.group.files.map((file) => ({ file, kind: 'file' }));
		case 'file':
			return item.file.matches.map((match) => ({ file: item.file, kind: 'match', match }));
		case 'match':
			return [];
	}
}

/**
 * A search's results as VS Code's Search view shows them, everything expanded as its `alwaysExpand`
 * default has them. Each search starts a tree of its own, without the focus, selection and collapsed
 * rows of the one before, as VS Code's view gives its tree a new input; its rows follow the results
 * as they stream in, whether or not the view shows them.
 */
export class SearchResultsTree {
	readonly #listeners = new Set<() => void>();
	readonly #search: FileTextSearch;
	readonly #unsubscribe: () => void;
	#groups: readonly TextSearchGroup[];
	#model: VirtualTreeModel<string, SearchTreeItem>;
	#serial: number;

	constructor(search: FileTextSearch) {
		const { groups, serial } = search.state;
		this.#groups = groups;
		this.#search = search;
		this.#serial = serial;
		this.#model = this.#build();
		this.#unsubscribe = search.subscribe(() => this.#follow());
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

	/**
	 * Focuses, selects and reveals the match after or before the first selected row, as VS Code's
	 * Focus Next and Previous Search Result do: past the ends to the other one, and expanding the
	 * collapsed rows on its way. Answers the match; null without any.
	 */
	selectMatch(direction: 'next' | 'previous'): SearchTreeMatch | null {
		const found = direction === 'next' ? this.#nextMatch() : this.#previousMatch();
		if (found === null) return null;
		const model = this.#model;
		const key = searchTreeKey(found);
		model.setFocus(key);
		model.setAnchor(key);
		model.setSelection([key]);
		model.reveal(key);
		return found;
	}

	dispose(): void {
		this.#unsubscribe();
		this.#listeners.clear();
		this.#model.dispose();
	}

	#build(): VirtualTreeModel<string, SearchTreeItem> {
		const model = new VirtualTreeModel<string, SearchTreeItem>({
			compressed: false,
			expandedByDefault: () => true,
			input: INPUT,
			source: {
				children: (item) => childrenOf(item, this.#groups),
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
		this.#groups = groups;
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
