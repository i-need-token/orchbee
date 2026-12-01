import {
	filePathKey,
	isFilePathWithin,
	type FilePathRules,
	type FileResource,
} from '../../file-session';
import type { FileTabFileInput, FileTabSearchFileInput } from '../file-tab-inputs';
import { fileTabFile, type FileTab } from './file-tabs';
import { isSearchEditorPath } from './isSearchEditorPath';

/** The file on the left of a change, as it is in its folder; null for any other left side. */
function leftFile(input: FileTab['input']): FileTabFileInput | null {
	return input.kind === 'change' && input.left?.kind === 'file' ? input.left : null;
}

/** A file or folder moved or renamed from within Orchbee, by its path before and after. */
export interface FileTabMove {
	readonly from: string;
	readonly to: string;
}

/** A change that closes as moves took away a file it shows. */
interface FileChangeMoved {
	/** The file it writes, on its right, where the moves took it; null where they left it. */
	readonly file: FileTabFileInput | null;
	readonly tab: FileTab;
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
	tabs: readonly Pick<FileTab, 'id' | 'input'>[],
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
 * The changes that moves took a side's file away from, which close, as VS Code's diffs close once a
 * side's file moved from within it. A rename that changes only case takes nothing away.
 */
export function fileChangesMoved(
	tabs: readonly FileTab[],
	moves: readonly FileTabMove[],
	rules: FilePathRules,
): readonly FileChangeMoved[] {
	const moved = (side: FileTabFileInput | null): FileTabFileInput | null => {
		if (side === null) return null;
		const away = moves.filter(({ to }) => !isFilePathWithin(side.resource.path, to, rules));
		return movedFile(side.resource, away, rules);
	};
	return tabs.flatMap((tab) => {
		if (tab.input.kind !== 'change') return [];
		const file = moved(fileTabFile(tab.input));
		return file === null && moved(leftFile(tab.input)) === null ? [] : [{ file, tab }];
	});
}

function isWithin(
	file: FileTabFileInput | null,
	paths: readonly string[],
	rules: FilePathRules,
): boolean {
	return file !== null && paths.some((path) => isFilePathWithin(file.resource.path, path, rules));
}

/**
 * The tabs that show a file at or below these paths: its text, or a change that has it on a side, as
 * VS Code closes the editors of the files its Explorer deletes.
 */
export function fileTabsWithin<Tab extends Pick<FileTab, 'input'>>(
	tabs: readonly Tab[],
	paths: readonly string[],
	rules: FilePathRules,
): readonly Tab[] {
	return tabs.filter(
		({ input }) =>
			isWithin(fileTabFile(input), paths, rules) || isWithin(leftFile(input), paths, rules),
	);
}

/** The tabs whose unsaved edits are of a file at or below these paths. */
export function unsavedFileTabsWithin(
	tabs: readonly FileTab[],
	paths: readonly string[],
	rules: FilePathRules,
): readonly FileTab[] {
	return tabs.filter(({ input, unsaved }) => unsaved && isWithin(fileTabFile(input), paths, rules));
}
