import {
	VirtualTreeModel,
	type VirtualTreeRow,
} from '../../../../../../../../../../../virtual-tree';
import type { MultiDiffEntry } from '../types/multi-diff-entry';
import type { MultiDiffFileRow } from '../utils/multi-diff-file-rows';

const ROOT = { key: 'root', kind: 'root' } as const;

/** What a row of the file list stands for; the root has no row of its own. */
export type MultiDiffFileItem = MultiDiffFileRow<MultiDiffEntry> | typeof ROOT;
export type MultiDiffFileTreeRow = VirtualTreeRow<string, MultiDiffFileItem>;

/** A multi-diff's file list: its rows, and the file it selects, which is the one in view. */
export class MultiDiffFileTree {
	#rows: readonly MultiDiffFileItem[] = [];
	#selected: string | null = null;

	readonly tree = new VirtualTreeModel<string, MultiDiffFileItem>({
		expandedByDefault: () => true,
		input: ROOT,
		source: {
			children: (item) => {
				if (item.kind === 'root') return this.#rows;
				return item.kind === 'folder' ? item.rows : [];
			},
			compressible: ({ kind }) => kind === 'folder',
			hasChildren: ({ kind }) => kind === 'folder',
			key: ({ key }) => key,
		},
	});

	/** Shows other rows, and selects the file listed under `key` in them. */
	show(rows: readonly MultiDiffFileItem[], key: string | null): void {
		this.#rows = rows;
		void this.tree.refresh(null, { recursive: true });
		this.#selected = null;
		this.select(key);
	}

	/** Selects the file listed under `key` and scrolls it into sight; null selects none. */
	select(key: string | null): void {
		if (key === this.#selected) return;
		this.#selected = key;
		if (key === null) {
			this.tree.setSelection([]);
			return;
		}
		const row = `file:${key}`;
		this.tree.setSelection([row]);
		this.tree.setFocus(row);
		this.tree.reveal(row);
	}

	/** Gives the keys' place to the selected file, or the first row, while no row has it. */
	focusRow(): void {
		if (this.tree.focus !== null) return;
		const [selected] = this.tree.selection;
		const first = this.tree.rowCount === 0 ? null : this.tree.rowAt(0).key;
		this.tree.setFocus(selected ?? first);
	}
}
