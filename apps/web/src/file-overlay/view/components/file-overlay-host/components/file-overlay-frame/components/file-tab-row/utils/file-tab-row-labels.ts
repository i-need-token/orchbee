import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { FileTabInput } from '../../../../../../../../file-tab-inputs';
import {
	fileComparisonDescriptions,
	fileTabComparison,
	fileTabLabels,
	fileTabPath,
	isFileTabChangeList,
	splitFileTabPath,
	type FileComparisonTab,
	type FileTab,
} from '../../../../../../../../model';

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

function comparisonTab(input: FileTabInput): FileComparisonTab | null {
	const compared = fileTabComparison(input);
	if (compared === null || input.kind !== 'change') return null;
	const left = splitFileTabPath(fileTabPath(compared.left));
	const right = splitFileTabPath(fileTabPath(compared.right));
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
export function fileTabDescriptions(tabs: readonly FileTab[]): readonly string[] {
	const comparisons = fileComparisonDescriptions(tabs.map(({ input }) => comparisonTab(input)));
	const files = fileTabLabels(
		tabs.map(({ input }) => (isNamedApart(input) ? '' : fileTabPath(input))),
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
