import { parseQuickOpenLink } from '../model';
import type { QuickOpenEntry } from './quick-open-rows';
import { quickOpenRowId } from './quickOpenRowId';

/** The copy of the row for a link, in the person's language. */
export interface QuickOpenLinkTexts {
	readonly invalidLink: string;
	readonly invalidLinkDescription: string;
	readonly openLink: string;
}

/** The row for text that is a link, which opens it or says that it is invalid; null for other text. */
export function quickOpenLinkEntry(text: string, texts: QuickOpenLinkTexts): QuickOpenEntry | null {
	const typed = text.trim();
	const link = parseQuickOpenLink(typed);
	if (link === null) return null;
	const id = quickOpenRowId('link');
	if (link === 'invalid') {
		return {
			// Choosing the row leaves the field as it is, as VS Code's row does nothing.
			completes: text,
			description: texts.invalidLinkDescription,
			id,
			kind: 'item',
			label: texts.invalidLink,
			value: { kind: 'link', link: null },
		};
	}
	return {
		description: typed,
		icon: { kind: 'product', name: 'link-external' },
		id,
		kind: 'item',
		label: texts.openLink,
		value: { kind: 'link', link },
	};
}
