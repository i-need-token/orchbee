import type { ConversationSuggestion } from '../../../../../../../../agent-conversation-model';

/** How well a name holds the query, the best first; null where it does not hold it. */
function nameRank(name: string, query: string): number | null {
	const whole = name.toLowerCase();
	const last =
		whole
			.split(/[\\/]/u)
			.filter((part) => part !== '')
			.at(-1) ?? whole;
	if (query === '') return 4;
	if (whole === query) return 0;
	if (last === query) return 1;
	if (whole.startsWith(query)) return 2;
	if (last.startsWith(query)) return 3;
	return whole.includes(query) ? 4 : null;
}

/**
 * The suggestions whose names hold the query, as the person reads them: the name typed in full first,
 * then names that start with it, then the rest, each in the order the Agent gave them. What the Agent
 * says of a command does not count, so a name typed in full is always first.
 */
export function rankSuggestions(
	suggestions: readonly ConversationSuggestion[],
	query: string,
): ConversationSuggestion[] {
	const needle = query.toLowerCase();
	const ranked: {
		readonly rank: number;
		readonly order: number;
		readonly suggestion: ConversationSuggestion;
	}[] = [];
	for (const [order, suggestion] of suggestions.entries()) {
		const rank = nameRank(suggestion.name, needle);
		if (rank !== null) ranked.push({ order, rank, suggestion });
	}
	ranked.sort((one, other) => one.rank - other.rank || one.order - other.order);
	return ranked.map(({ suggestion }) => suggestion);
}

/** Whether the person typed the suggestion's name in full, or its file's name. */
export function typedInFull(suggestion: ConversationSuggestion, query: string): boolean {
	const rank = nameRank(suggestion.name, query.toLowerCase());
	return query !== '' && rank !== null && rank <= 1;
}
