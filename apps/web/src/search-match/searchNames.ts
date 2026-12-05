import {
	createOrchbeeIntl,
	ORCHBEE_LOCALES,
	type IntlShape,
	type MessageDescriptor,
	type OrchbeeLocale,
} from '@orchbee/i18n';

/** What a search finds a named thing by: its name in both languages and its reviewed aliases. */
interface SearchNames {
	/** The reviewed aliases of both languages, so neither needs the other's words. */
	readonly aliases: readonly string[];
	/** The name in the other language, which a term matches as it does the name. */
	readonly alternateName: string;
	/** The name as it shows. */
	readonly name: string;
}

const alternates = new Map<OrchbeeLocale, IntlShape>();

/**
 * A thing's names for a search: its message in the person's language and in the other one, and the
 * words of its aliases message in both, a list parted by commas.
 */
export function searchNames(
	intl: IntlShape,
	label: MessageDescriptor,
	aliases?: MessageDescriptor,
): SearchNames {
	const alternate = alternateIntl(intl);
	return {
		aliases:
			aliases === undefined
				? []
				: [
						...aliasWords(intl.formatMessage(aliases)),
						...aliasWords(alternate.formatMessage(aliases)),
					],
		alternateName: alternate.formatMessage(label),
		name: intl.formatMessage(label),
	};
}

/** The messages of the language that is not the person's, kept once for each. */
function alternateIntl(intl: IntlShape): IntlShape {
	const locale =
		ORCHBEE_LOCALES.find((candidate) => candidate !== intl.locale) ?? ORCHBEE_LOCALES[0];
	const known = alternates.get(locale);
	if (known !== undefined) return known;
	const created = createOrchbeeIntl(locale);
	alternates.set(locale, created);
	return created;
}

function aliasWords(text: string): readonly string[] {
	return text
		.split(/[,，、]/u)
		.map((word) => word.trim())
		.filter(Boolean);
}
