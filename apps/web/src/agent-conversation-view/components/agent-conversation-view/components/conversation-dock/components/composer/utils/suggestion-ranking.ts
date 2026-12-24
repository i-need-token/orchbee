import type {
	ConversationCommandGroup,
	ConversationSuggestion,
} from '../../../../../../../../agent-conversation-model';

/** The order of the "/" menu's groups, by what the commands are for. */
const GROUP_ORDER: readonly ConversationCommandGroup[] = [
	'conversation',
	'model',
	'view',
	'agent',
	'yours',
	'skill',
];

/** Where a suggestion goes in the "/" menu: the commands used lately first, then by group. */
function sectionOf(suggestion: ConversationSuggestion, recent: readonly string[]): number {
	const used = recent.indexOf(suggestion.name);
	if (used !== -1) return used;
	const group = suggestion.group === null ? -1 : GROUP_ORDER.indexOf(suggestion.group);
	return recent.length + (group === -1 ? GROUP_ORDER.length : group);
}

/**
 * The suggestions in the order the "/" menu lists them with nothing typed after the `/`: those
 * used lately, the latest first, then each group in its place, in the order they came.
 */
export function inSections(
	suggestions: readonly ConversationSuggestion[],
	recent: readonly string[],
): ConversationSuggestion[] {
	return suggestions
		.map((suggestion, order) => ({ order, section: sectionOf(suggestion, recent), suggestion }))
		.sort((one, other) => one.section - other.section || one.order - other.order)
		.map(({ suggestion }) => suggestion);
}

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
 * says of a command does not count, so a name typed in full is always first. A command the menu leaves
 * out shows once its name is typed in full, and before that where none listed starts as typed, which
 * is known once no `more` may arrive.
 */
export function rankSuggestions(
	suggestions: readonly ConversationSuggestion[],
	query: string,
	more: boolean,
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
	const starts = more || ranked.some((one) => one.rank <= 3 && one.suggestion.typedOnly !== true);
	return ranked
		.filter(({ rank, suggestion }) => suggestion.typedOnly !== true || rank <= (starts ? 1 : 3))
		.map(({ suggestion }) => suggestion);
}

/** Whether the suggestion's name, or its file's name, starts with what the person typed. */
export function startsAsTyped(suggestion: ConversationSuggestion, query: string): boolean {
	const rank = nameRank(suggestion.name, query.toLowerCase());
	return query === '' || (rank !== null && rank <= 3);
}

/** Whether the person typed the suggestion's name in full, or its file's name. */
export function typedInFull(suggestion: ConversationSuggestion, query: string): boolean {
	const rank = nameRank(suggestion.name, query.toLowerCase());
	return query !== '' && rank !== null && rank <= 1;
}
