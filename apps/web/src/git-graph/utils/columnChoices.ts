import { gitGraphMessages, type IntlShape } from '@orchbee/i18n';

import type { GraphColumns } from '../model/graph-columns';

/** One column beside the message, as the menus that show and hide the columns list it. */
export interface GraphColumnChoice {
	/** Whether the person left it on. */
	readonly checked: boolean;
	readonly column: keyof GraphColumns;
	/** Its name, the one its heading has. */
	readonly label: string;
	/** Why it does not show though it is left on; undefined while it shows, and for one turned off. */
	readonly note: string | undefined;
}

/** The columns from the list's start to its end, each by the name of its heading. */
const NAMES = [
	{ column: 'author', name: gitGraphMessages.columnAuthor },
	{ column: 'date', name: gitGraphMessages.columnDate },
	{ column: 'commit', name: gitGraphMessages.columnCommit },
] as const;

/**
 * The rows that show and hide the columns beside the message, the same in the view's menu and on a
 * right-click on the headings. A column left on that the list is too narrow for says so, because its
 * check alone would read as if nothing happened; `shown` is null while no list is drawn to tell.
 */
export function columnChoices(
	intl: IntlShape,
	chosen: GraphColumns,
	shown: GraphColumns | null,
): readonly GraphColumnChoice[] {
	return NAMES.map(({ column, name }) => ({
		checked: chosen[column],
		column,
		label: intl.formatMessage(name),
		note:
			chosen[column] && shown?.[column] === false
				? intl.formatMessage(gitGraphMessages.viewNoRoom)
				: undefined,
	}));
}
