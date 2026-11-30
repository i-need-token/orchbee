import type { ActionInputValidation } from '@orchbee/actions';

import type { FileSearchRowInput } from '../../../file-search-actions';

/** What a row's command takes: its row's key, or nothing for the results' focused row. */
export const searchRowInput: ActionInputValidation<FileSearchRowInput> = {
	name: 'file-search-row',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		if (
			typeof input === 'object' &&
			input !== null &&
			'row' in input &&
			typeof input.row === 'string'
		) {
			return { data: { row: input.row }, success: true };
		}
		return { code: 'expected-row', success: false };
	},
};
