import { VirtualTreeModel, type VirtualTreeRow } from '../virtual-tree';
import type { ChangedFilesRow, ListedFile } from './changed-file-rows';

const ROOT = { key: 'root', kind: 'root' } as const;

/** What a row of the list stands for; the root has no row of its own. */
export type ChangedFilesItem<File extends ListedFile> = ChangedFilesRow<File> | typeof ROOT;
export type ChangedFilesTreeRow<File extends ListedFile> = VirtualTreeRow<
	string,
	ChangedFilesItem<File>
>;

/** What the keys and a filter find a row by: the file's name, or the folders its row stands for. */
export function changedFilesRowName<File extends ListedFile & { readonly name: string }>({
	element,
	segments,
}: ChangedFilesTreeRow<File>): string {
	if (element.kind === 'file') return element.file.name;
	return changedFoldersOf(segments.map((segment) => segment.element)).join('/');
}

/** The names of the folders one row stands for. */
export function changedFoldersOf<File extends ListedFile>(
	items: readonly ChangedFilesItem<File>[],
): readonly string[] {
	return items.map((item) => (item.kind === 'folder' ? item.name : ''));
}

/** A list of changed files: its rows, and the file it selects. */
export class ChangedFilesTree<File extends ListedFile> {
	#rows: readonly ChangedFilesItem<File>[] = [];
	#selected: string | null = null;

	readonly tree = new VirtualTreeModel<string, ChangedFilesItem<File>>({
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
	show(rows: readonly ChangedFilesItem<File>[], key: string | null): void {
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
