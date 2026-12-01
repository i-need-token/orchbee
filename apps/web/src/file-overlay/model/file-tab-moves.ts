import {
	filePathKey,
	isFilePathWithin,
	type FilePathRules,
	type FileResource,
} from '../../file-session';
import type { FileTabFileInput, FileTabSearchFileInput } from '../file-tab-inputs';
import { fileTabFile, type FileTab } from './file-tabs';
import { isSearchEditorPath } from './isSearchEditorPath';

/** The working tree's file a tab shows: its text, or the side of a change that is that file. */
function workingTreeFile(input: FileTab['input']): FileTabFileInput | null {
	const file = fileTabFile(input);
	if (file !== null) return file;
	return input.kind === 'change' && input.left?.kind === 'file' ? input.left : null;
}

/** A file or folder moved or renamed from within Orchbee, by its path before and after. */
export interface FileTabMove {
	readonly from: string;
	readonly to: string;
}

/** A tab whose file moved, and that file where it went. */
interface FileTabMoved {
	readonly id: string;
	readonly input: FileTabFileInput | FileTabSearchFileInput;
}

/** A file where moves took it, below the new path of the one it was at or below; null for none. */
function movedFile(
	{ path }: FileResource,
	moves: readonly FileTabMove[],
	rules: FilePathRules,
): FileTabFileInput | null {
	const move = moves.find(({ from }) => isFilePathWithin(path, from, rules));
	if (move === undefined) return null;
	const moved = `${move.to}${path.slice(move.from.length)}`;
	return { kind: 'file', resource: { key: filePathKey(moved, rules), path: moved } };
}

/**
 * The file tabs that follow moves, as VS Code's editors follow a file moved from within it; a search
 * editor follows its file while that keeps a search editor's extension.
 */
export function fileTabMoves(
	tabs: readonly FileTab[],
	moves: readonly FileTabMove[],
	rules: FilePathRules,
): readonly FileTabMoved[] {
	return tabs.flatMap(({ id, input }): readonly FileTabMoved[] => {
		const { kind } = input;
		if (kind !== 'file' && kind !== 'search-file') return [];
		const moved = movedFile(input.resource, moves, rules);
		if (moved === null) return [];
		const { resource } = moved;
		if (kind === 'file') return [{ id, input: moved }];
		return isSearchEditorPath(resource.path) ? [{ id, input: { kind, resource } }] : [];
	});
}

/**
 * The changes whose working tree side moves took away, which close, as VS Code's diffs close once a
 * side's file moved from within it, each with that file where it went. A rename that changes only
 * case takes nothing away.
 */
export function fileChangesMoved(
	tabs: readonly FileTab[],
	moves: readonly FileTabMove[],
	rules: FilePathRules,
): readonly { readonly file: FileTabFileInput; readonly tab: FileTab }[] {
	return tabs.flatMap((tab) => {
		const side = tab.input.kind === 'change' ? workingTreeFile(tab.input) : null;
		if (side === null) return [];
		const away = moves.filter(({ to }) => !isFilePathWithin(side.resource.path, to, rules));
		const file = movedFile(side.resource, away, rules);
		return file === null ? [] : [{ file, tab }];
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
