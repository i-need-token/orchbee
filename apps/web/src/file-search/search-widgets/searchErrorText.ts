import { fileSearchMessages, type IntlShape } from '@orchbee/i18n';

import type { FileError } from '../../file-session';

/** VS Code's message under the search box: why its text could not be searched; null for none. */
export function searchErrorText(
	intl: IntlShape,
	{
		error,
		invalidRegex,
		missingFolder = null,
	}: {
		readonly error: FileError | null;
		readonly invalidRegex: string | null;
		/** The first folder asked for, where none of them exists; null otherwise. */
		readonly missingFolder?: string | null;
	},
): string | null {
	if (invalidRegex !== null) {
		return intl.formatMessage(fileSearchMessages.viewRegexParseErrorDetail, {
			detail: invalidRegex,
		});
	}
	if (missingFolder !== null) {
		return intl.formatMessage(fileSearchMessages.viewFolderNotFound, { path: missingFolder });
	}
	if (error === null) return null;
	if (error.code === 'invalid-regex') {
		return error.detail === undefined || error.detail === ''
			? intl.formatMessage(fileSearchMessages.viewRegexParseError)
			: intl.formatMessage(fileSearchMessages.viewRegexParseErrorDetail, { detail: error.detail });
	}
	if (error.code === 'unavailable' && error.reason === 'search-binary') {
		return intl.formatMessage(fileSearchMessages.viewSearchUnavailable);
	}
	return intl.formatMessage(fileSearchMessages.viewSearchFailed);
}
