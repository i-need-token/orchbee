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
} from '../../../../../../../../model';

/** Whether a tab's name already tells it from every file's, so that it takes no part in telling files apart. */
function isNamedApart(input: FileTabInput): boolean {
	return (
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

/** The folders that tell the row's tabs apart, each empty where its tab's name does. */
export function fileTabDescriptions(inputs: readonly FileTabInput[]): readonly string[] {
	const comparisons = fileComparisonDescriptions(inputs.map(comparisonTab));
	const files = fileTabLabels(
		inputs.map((input) => (isNamedApart(input) ? '' : fileTabPath(input))),
	);
	return inputs.map((input, index) =>
		isFileTabChangeList(input) ? '' : (comparisons[index] ?? files[index]?.description ?? ''),
	);
}

/** What a tab's tooltip reads: its file's whole path, both of a comparison's, or else its name. */
export function fileTabTooltip(input: FileTabInput, name: string, intl: IntlShape): string {
	const path = fileTabPath(input);
	if (path === '') return name;
	const compared = fileTabComparison(input);
	const left = compared === null ? path : fileTabPath(compared.left);
	return left === path
		? path
		: intl.formatMessage(fileOverlayMessages.compareTitle, { left, right: path });
}
