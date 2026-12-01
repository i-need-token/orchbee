import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

/** How many files a card names at most. */
const NAMED_FILES = 3;

/** The files a card tells of, the first few by name. */
export function unsavedFileNames(
	files: readonly { readonly name: string }[],
	intl: IntlShape,
): string {
	const names = files.slice(0, NAMED_FILES).map(({ name }) => name);
	const more = files.length - names.length;
	if (more > 0)
		names.push(intl.formatMessage(fileOverlayMessages.unsavedMoreFiles, { count: more }));
	return intl.formatList(names, { style: 'narrow', type: 'conjunction' });
}
