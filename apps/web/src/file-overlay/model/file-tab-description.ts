import type { FileTabInput } from '../file-tab-inputs';
import {
	fileComparisonFolders,
	fileTabFolder,
	splitFileTabPath,
	type FileComparisonTab,
	type FileTabPlace,
} from './file-tab-labels';
import { fileTabComparison, fileTabPath, type FileTab } from './file-tabs';
import { fileTabIcon } from './fileTabIcon';

/** A compared text's name, and its folder as its labels tell it; null for a new file's. */
function comparedText(
	input: FileTabInput,
	place: FileTabPlace | null,
): { readonly folder: string | null; readonly name: string } {
	const path = fileTabPath(input);
	const { folder, name } = splitFileTabPath(path);
	return { folder: folder === '' ? null : fileTabFolder(path, place), name };
}

/** A tab that compares two texts, as its labels tell it; null for any other. */
export function fileComparisonTab(
	input: FileTabInput,
	place: FileTabPlace | null,
): FileComparisonTab | null {
	const compared = fileTabComparison(input);
	if (compared === null || input.kind !== 'change') return null;
	const left = comparedText(compared.left, place);
	const right = comparedText(compared.right, place);
	return {
		folders: [left.folder, right.folder],
		name: input.title,
		sameName: left.name === right.name,
	};
}

/**
 * What tells a tab beside its name where no row of tabs does, as VS Code's editor picker shows it: its
 * file's folder, both of a comparison's, the number of a new file named by its words, and nothing for
 * a tab that shows no file.
 */
export function fileTabDescription(
	{ input, words }: Pick<FileTab, 'input' | 'words'>,
	place: FileTabPlace | null,
): string {
	if (fileTabIcon(input) !== null) return '';
	if (input.kind === 'untitled') return words === undefined ? '' : input.name;
	const comparison = fileComparisonTab(input, place);
	return comparison === null
		? fileTabFolder(fileTabPath(input), place)
		: fileComparisonFolders(comparison.folders, place);
}
