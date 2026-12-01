import {
	fileNameComparer,
	filePathChild,
	filePathKey,
	filePathName,
	isExcludedByDefault,
	isFilePathWithin,
} from '../../../../../../../../../../../file-session';
import {
	VirtualTreeModel,
	type VirtualTreeRow,
} from '../../../../../../../../../../../virtual-tree';
import type {
	FileOverlayFolders,
	FileOverlayPlace,
} from '../../../../../../../../../file-overlay-contract';

/** An entry of the folder a breadcrumb opens, or of one below it. */
export interface BreadcrumbsFolderItem {
	readonly directory: boolean;
	readonly name: string;
	readonly path: string;
}

export type BreadcrumbsFolderTreeRow = VirtualTreeRow<string, BreadcrumbsFolderItem>;

interface BreadcrumbsFolderTreeOptions {
	readonly folder: string;
	readonly list: FileOverlayFolders['list'];
	/** The locale the names sort in. */
	readonly locale: string;
	readonly place: FileOverlayPlace;
}

/**
 * The folder a breadcrumb opens, as VS Code's breadcrumbs list it: folders first, then files, each by
 * name. Inside the Workspace's root it leaves out what the Explorer's `files.exclude` hides, and
 * everywhere a name that no request can carry.
 */
export class BreadcrumbsFolderTree {
	readonly tree: VirtualTreeModel<string, BreadcrumbsFolderItem>;
	readonly #place: FileOverlayPlace;

	constructor({ folder, list, locale, place }: BreadcrumbsFolderTreeOptions) {
		const { root, rules } = place;
		const compareNames = fileNameComparer(locale);
		this.#place = place;
		this.tree = new VirtualTreeModel<string, BreadcrumbsFolderItem>({
			input: { directory: true, name: filePathName(folder, rules), path: folder },
			source: {
				children: async (item, signal) => {
					const listed = await list(item.path, signal);
					if (listed.kind === 'error') throw new Error(listed.error.code);
					const items: BreadcrumbsFolderItem[] = [];
					for (const { name, type, unrepresentable } of listed.value) {
						if (unrepresentable) continue;
						const path = filePathChild(item.path, name, rules);
						const inside = root !== null && isFilePathWithin(path, root, rules);
						if (inside && isExcludedByDefault(name)) continue;
						items.push({ directory: type === 'directory', name, path });
					}
					return items.sort((one, other) => {
						if (one.directory !== other.directory) return one.directory ? -1 : 1;
						return compareNames(one.name, other.name);
					});
				},
				hasChildren: ({ directory }) => directory,
				key: ({ path }) => filePathKey(path, rules),
			},
		});
	}

	/** Calls `listener` after any change of the rows; the returned function stops following. */
	readonly subscribe = (listener: () => void): (() => void) => this.tree.subscribe(listener);

	/** Reads the folder and focuses the breadcrumb's own entry in it; false where it cannot be read. */
	async read(breadcrumb: string): Promise<boolean> {
		try {
			await this.tree.refresh(null);
		} catch {
			return false;
		}
		this.tree.setFocus(filePathKey(breadcrumb, this.#place.rules));
		return true;
	}

	/** Scrolls the breadcrumb's entry to the middle, once the tree shows. */
	reveal(): void {
		const { focus } = this.tree;
		if (focus !== null) this.tree.reveal(focus, { relativeTop: 0.5 });
	}
}
