import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { FileTabInput } from '../../../../../../../../file-tab-inputs';
import {
	fileComparisonDescriptions,
	fileComparisonTab,
	fileFolderDescriptions,
	fileTabComparison,
	fileTabPath,
	splitFileTabPath,
	type FileFolderTab,
	type FileTab,
} from '../../../../../../../../model';
import type { FileOverlayPlace } from '../../../../../../../file-overlay-contract';

/** A tab of a file or of a change to one; null for one that its file's folder does not tell apart. */
function folderTab(input: FileTabInput): FileFolderTab | null {
	const path = fileTabPath(input);
	switch (input.kind) {
		case 'change':
			return fileTabComparison(input) === null ? { name: input.title, path } : null;
		case 'commit-message':
		case 'file':
			return { name: splitFileTabPath(path).name, path };
		case 'commit-diff':
		case 'git-output':
		case 'markdown-preview':
		case 'multi-diff':
		case 'search-editor':
		case 'search-file':
		case 'stash-diff':
		case 'untitled':
			return null;
	}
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
		tabs.map(({ input }) => fileComparisonTab(input, place)),
		place,
	);
	const files = fileFolderDescriptions(
		tabs.map(({ input }) => folderTab(input)),
		place,
	);
	return tabs.map(
		(tab, index) => untitledDescription(tab, tabs) ?? comparisons[index] ?? files[index] ?? '',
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
