import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { FileTabInput } from '../../../../../../../../file-tab-inputs';
import {
	fileComparisonDescriptions,
	fileTabComparison,
	fileTabFolder,
	fileTabLabels,
	fileTabPath,
	isFileTabChangeList,
	splitFileTabPath,
	type FileComparisonTab,
	type FileTab,
} from '../../../../../../../../model';
import type { FileOverlayPlace } from '../../../../../../../file-overlay-contract';

/** Whether a tab's name already tells it from every file's, so that it takes no part in telling files apart. */
function isNamedApart(input: FileTabInput): boolean {
	return (
		input.kind === 'git-output' ||
		input.kind === 'markdown-preview' ||
		input.kind === 'search-editor' ||
		input.kind === 'search-file' ||
		fileTabComparison(input) !== null
	);
}

/** A compared text's name, and its folder as its labels tell it; null for a new file's. */
function comparedText(
	input: FileTabInput,
	place: FileOverlayPlace | null,
): { readonly folder: string | null; readonly name: string } {
	const path = fileTabPath(input);
	const { folder, name } = splitFileTabPath(path);
	return { folder: folder === '' ? null : fileTabFolder(path, place), name };
}

function comparisonTab(
	input: FileTabInput,
	place: FileOverlayPlace | null,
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

/** The number that tells a new file named by its words from the others named by the same ones. */
function untitledDescription({ input, words }: FileTab, tabs: readonly FileTab[]): string | null {
	if (input.kind !== 'untitled' || words === undefined) return null;
	const alike = tabs.filter((tab) => tab.input.kind === 'untitled' && tab.words === words);
	return alike.length > 1 ? input.name : '';
}

/**
 * The folders that tell the row's tabs apart, or the numbers of new files, each empty where its tab's
 * name does.
 */
export function fileTabDescriptions(
	tabs: readonly FileTab[],
	place: FileOverlayPlace | null,
): readonly string[] {
	const comparisons = fileComparisonDescriptions(
		tabs.map(({ input }) => comparisonTab(input, place)),
		place,
	);
	const files = fileTabLabels(
		tabs.map(({ input }) => (isNamedApart(input) ? '' : fileTabPath(input))),
		place,
	);
	return tabs.map((tab, index) =>
		isFileTabChangeList(tab.input)
			? ''
			: (untitledDescription(tab, tabs) ?? comparisons[index] ?? files[index]?.description ?? ''),
	);
}

/**
 * What a tab's tooltip reads: its file's whole path, both of a comparison's, a new file's words with
 * its number, or else its name.
 */
export function fileTabTooltip({ input, words }: FileTab, name: string, intl: IntlShape): string {
	const path = fileTabPath(input);
	if (path === '') return name;
	if (input.kind === 'untitled' && words !== undefined) return `${words} • ${path}`;
	const compared = fileTabComparison(input);
	const left = compared === null ? path : fileTabPath(compared.left);
	return left === path
		? path
		: intl.formatMessage(fileOverlayMessages.compareTitle, { left, right: path });
}
