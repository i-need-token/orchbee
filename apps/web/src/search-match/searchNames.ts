import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';

import { alternateIntl } from './alternateIntl';

/** What a search finds a named thing by: its name in both languages and its reviewed aliases. */
interface SearchNames {
	/** The reviewed aliases of both languages, so neither needs the other's words. */
	readonly aliases: readonly string[];
	/** The name in the other language, which a term matches as it does the name. */
	readonly alternateName: string;
	/** The name as it shows. */
	readonly name: string;
}

/**
 * A thing's names for a search: its message in the person's language and in the other one, and the
 * words of each aliases message in both, each a list parted by commas.
 */
export function searchNames(
	intl: IntlShape,
	label: MessageDescriptor,
	...aliases: readonly (MessageDescriptor | undefined)[]
): SearchNames {
	const alternate = alternateIntl(intl);
	return {
		aliases: aliases.flatMap((words) =>
			words === undefined
				? []
				: [...aliasWords(intl.formatMessage(words)), ...aliasWords(alternate.formatMessage(words))],
		),
		alternateName: alternate.formatMessage(label),
		name: intl.formatMessage(label),
	};
}

function aliasWords(text: string): readonly string[] {
	return text
		.split(/[,，、]/u)
		.map((word) => word.trim())
		.filter(Boolean);
}
