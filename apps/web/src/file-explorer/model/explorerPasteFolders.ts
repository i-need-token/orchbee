import { filePathKey, filePathParent, isFilePathWithin } from '../../file-session';
import type { ExplorerFileContext } from './ExplorerFileContext';
import { explorerFocusedItem } from './explorerFocusedItem';
import { isNameableItem } from './isNameableItem';

type ShownTree = NonNullable<ReturnType<ExplorerFileContext['shown']>>;

/**
 * The folder each source goes to in a paste, in their order, as VS Code's Paste chooses it: the
 * focused folder, the focused file's folder or the root, and for the focused item itself the folder
 * that holds it. A source whose place is unknown is empty. Null when one holds the focused item.
 */
export function explorerPasteFolders(
	{ model, root, rules }: ShownTree,
	sources: readonly string[],
): readonly string[] | null {
	const focused = explorerFocusedItem(model);
	const element = focused !== null && isNameableItem(focused) ? focused : null;
	const path = element?.path ?? root;
	const key = filePathKey(path, rules);
	const holder = filePathParent(path, rules) ?? root;
	const folder = element === null || element.directory ? path : holder;
	const folders: string[] = [];
	for (const source of sources) {
		if (source === '') folders.push(folder);
		else if (filePathKey(source, rules) === key) folders.push(holder);
		else if (isFilePathWithin(path, source, rules)) return null;
		else folders.push(folder);
	}
	return folders;
}
