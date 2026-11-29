import { filePathKey, isFilePathWithin, type FilePathRules } from '../../file-session';
import type { FileTabFileInput } from '../file-tab-inputs';
import type { FileTab } from './file-tabs';

/** The working tree's file a tab shows: its text, or the side of a change that is that file. */
function workingTreeFile(input: FileTab['input']): FileTabFileInput | null {
	if (input.kind === 'file') return input;
	if (input.kind === 'change' && input.right.kind === 'file') return input.right;
	return null;
}

/** A file or folder moved or renamed from within Orchbee, by its path before and after. */
export interface FileTabMove {
	readonly from: string;
	readonly to: string;
}

/**
 * The file tabs that follow moves, as VS Code's editors follow a file moved from within it: each
 * file at or below a moved path takes the path below its new one.
 */
export function fileTabMoves(
	tabs: readonly FileTab[],
	moves: readonly FileTabMove[],
	rules: FilePathRules,
): readonly { readonly id: string; readonly input: FileTabFileInput }[] {
	return tabs.flatMap((tab) => {
		if (tab.input.kind !== 'file') return [];
		const { path } = tab.input.resource;
		const move = moves.find((each) => isFilePathWithin(path, each.from, rules));
		if (move === undefined) return [];
		const moved = `${move.to}${path.slice(move.from.length)}`;
		const input: FileTabFileInput = {
			kind: 'file',
			resource: { key: filePathKey(moved, rules), path: moved },
		};
		return [{ id: tab.id, input }];
	});
}

/**
 * The tabs that show a file at or below these paths: its text, or a change whose working tree side
 * it is, as VS Code closes the editors of the files its Explorer deletes.
 */
export function fileTabsWithin(
	tabs: readonly FileTab[],
	paths: readonly string[],
	rules: FilePathRules,
): readonly FileTab[] {
	return tabs.filter((tab) => {
		const file = workingTreeFile(tab.input);
		return file !== null && paths.some((path) => isFilePathWithin(file.resource.path, path, rules));
	});
}
