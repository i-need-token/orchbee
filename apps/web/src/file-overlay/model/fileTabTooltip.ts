import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import { fileTabComparison, fileTabPath, type FileTab } from './file-tabs';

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
