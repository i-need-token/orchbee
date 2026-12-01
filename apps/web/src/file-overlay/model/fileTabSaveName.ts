import type { IntlShape } from '@orchbee/i18n';

import type { FileTabInput } from '../file-tab-inputs';
import { fileTabName } from '../fileTabName';
import { splitFileTabPath } from './file-tab-labels';
import { fileTabPath } from './file-tabs';

/**
 * What a question about a tab's unsaved edits calls them: the tab's name, or the name of the file a
 * diff edits, as VS Code's asks by a diff's modified side.
 */
export function fileTabSaveName(input: FileTabInput, intl: IntlShape): string {
	const { name } = splitFileTabPath(fileTabPath(input));
	return input.kind === 'change' ? name : fileTabName(input, name, intl);
}
