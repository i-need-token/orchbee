import { matchSearchItem, searchTerms } from '../../search-match';

/**
 * Whether a Settings query finds something by its texts, the first its name and the rest further
 * words that find it. Every term must match, as in Search; an empty query matches everything.
 */
export function matchesSettingsQuery(query: string, texts: readonly string[]): boolean {
	const [name = '', ...aliases] = texts;
	return matchSearchItem({ aliases, name }, searchTerms(query)) !== null;
}
