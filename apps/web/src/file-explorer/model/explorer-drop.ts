import {
	type FilePathRules,
	filePathKey,
	filePathParent,
	isFilePathWithin,
} from '../../file-session';
import type { VirtualTreeDropReaction } from '../../virtual-tree';
import type { ExplorerItem } from './explorer-item';
import { isNameableItem } from './isNameableItem';

/** Where a drop would land: the root of the tree, how paths compare there, and whether it copies. */
interface ExplorerDropPlace {
	readonly copies: boolean;
	readonly root: string;
	readonly rules: FilePathRules;
}

/** Whether an item sits in `folder` itself. */
export function isDirectlyIn(path: string, folder: string, rules: FilePathRules): boolean {
	const parent = filePathParent(path, rules);
	return parent !== null && filePathKey(parent, rules) === filePathKey(folder, rules);
}

/** The folder a drop on `target` goes into: a folder itself, a file's folder, or the root for null. */
export function explorerDropFolder(
	target: ExplorerItem | null,
	{ root, rules }: Pick<ExplorerDropPlace, 'root' | 'rules'>,
): string {
	if (target === null) return root;
	return target.directory ? target.path : (filePathParent(target.path, rules) ?? root);
}

/**
 * How the Explorer takes a drag of files from outside over `target`, or over the space below its rows
 * for null, as VS Code's does: it copies them wherever its own could go; null refuses.
 */
export function explorerImportReaction(
	target: ExplorerItem | null,
): VirtualTreeDropReaction | null {
	if (target === null) return { copies: true };
	if (!isNameableItem(target)) return null;
	return target.directory ? { autoExpand: true, copies: true } : { bubble: 'up', copies: true };
}

/**
 * How the Explorer takes a drag of its own `items` over `target`, or over the space below its rows
 * for null, by VS Code's rules; null refuses. Nothing drops on itself or inside itself, and a move
 * has somewhere to go. A folder takes the drop and opens under a pointer that rests on it; a file
 * hands it to its folder.
 */
export function explorerDropReaction(
	items: readonly ExplorerItem[],
	target: ExplorerItem | null,
	place: ExplorerDropPlace,
): VirtualTreeDropReaction | null {
	const { copies, root, rules } = place;
	if (items.length === 0) return null;
	if (target === null) {
		return !copies && items.every((item) => isDirectlyIn(item.path, root, rules))
			? null
			: { copies };
	}
	if (!isNameableItem(target)) return null;
	const refused = items.some(
		(item) =>
			isFilePathWithin(target.path, item.path, rules) ||
			(!copies && isDirectlyIn(item.path, target.path, rules)),
	);
	if (refused) return null;
	return target.directory ? { autoExpand: true, copies } : { bubble: 'up', copies };
}
