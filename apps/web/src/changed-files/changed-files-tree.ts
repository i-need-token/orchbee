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

/** Where a person left a list of changed files, for it to go on from there. */
export interface ChangedFilesLeft {
	readonly focus: string | null;
	/** The folders folded, by the keys of their rows. */
	readonly folded: ReadonlySet<string>;
	readonly scrollTop: number;
	readonly selection: readonly string[];
}

/** The folders among rows, each before the ones in it. */
function foldersAmong<File extends ListedFile>(
	rows: readonly ChangedFilesItem<File>[],
): readonly Extract<ChangedFilesRow<File>, { kind: 'folder' }>[] {
	return rows.flatMap((row) => (row.kind === 'folder' ? [row, ...foldersAmong(row.rows)] : []));
}

/**
 * A list of changed files: its rows, the folders folded in it, and the file it selects. A folder
 * stays folded while the list shows other files or no folders.
 */
export class ChangedFilesTree<File extends ListedFile> {
	readonly #folded: Set<string>;
	/** Where to go on from once there are rows; null after that. */
	#left: ChangedFilesLeft | null;
	#rows: readonly ChangedFilesItem<File>[] = [];
	#selected: string | null = null;

	readonly tree = new VirtualTreeModel<string, ChangedFilesItem<File>>({
		expandedByDefault: ({ key }) => !this.#folded.has(key),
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

	/** Goes on from where such a list was left; null for one that starts at its top, all unfolded. */
	constructor(left: ChangedFilesLeft | null = null) {
		this.#folded = new Set(left?.folded);
		this.#left = left;
		this.tree.subscribe((event) => {
			if (event.kind !== 'collapse') return;
			const { collapsed, key, recursive } = event;
			const folders = foldersAmong(this.#rows);
			const folder = folders.find((each) => each.key === key);
			const within = folder !== undefined && recursive ? foldersAmong(folder.rows) : [];
			for (const each of key === null ? folders : [folder, ...within]) {
				if (each === undefined) continue;
				if (collapsed) this.#folded.add(each.key);
				else this.#folded.delete(each.key);
			}
		});
	}

	/** Where the list is now. */
	left(): ChangedFilesLeft {
		if (this.#left !== null) return this.#left;
		const { focus, scrollTop, selection } = this.tree;
		return { focus, folded: new Set(this.#folded), scrollTop, selection: [...selection] };
	}

	/** Shows other rows, and selects the file listed under `key` in them. */
	show(rows: readonly ChangedFilesItem<File>[], key: string | null): void {
		this.#rows = rows;
		void this.tree.refresh(null, { recursive: true });
		const left = this.#left;
		if (left !== null && rows.length > 0) {
			this.#left = null;
			this.tree.setSelection(left.selection);
			this.tree.setFocus(left.focus);
			this.tree.setScrollTop(left.scrollTop);
		}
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
