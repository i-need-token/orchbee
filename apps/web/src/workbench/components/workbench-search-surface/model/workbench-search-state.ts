import type { WorkbenchSearchFilter } from '../../../types/workbench-search';

interface WorkbenchSearchSnapshot {
	readonly filter: WorkbenchSearchFilter;
	/** The row the keys or the pointer made active; null for the list's own first choice. */
	readonly highlightedResultId: string | null;
	/** The filter a leading `>` left for Actions, which deleting the `>` returns to; null for none. */
	readonly prefixFrom: WorkbenchSearchFilter | null;
	readonly query: string;
	readonly queryRevision: number;
}

export type WorkbenchSearchState =
	| {
			readonly kind: 'closed';
			readonly nextSessionId: number;
	  }
	| ({
			readonly kind: 'browsing';
			readonly nextSessionId: number;
			readonly sessionId: number;
	  } & WorkbenchSearchSnapshot)
	| {
			readonly actionResultId: string;
			readonly highlightedResultId: string | null;
			readonly kind: 'picking-argument';
			readonly nextSessionId: number;
			readonly parent: WorkbenchSearchSnapshot;
			readonly query: string;
			readonly queryRevision: number;
			readonly sessionId: number;
	  };

export type WorkbenchSearchEvent =
	/**
	 * An entry to Search, which opens it at its filter. Open, the entry of the filter it shows closes
	 * it, and another entry shows that filter with the text kept.
	 */
	| { readonly filter: WorkbenchSearchFilter; readonly type: 'open' }
	| { readonly type: 'close' }
	| { readonly filter: WorkbenchSearchFilter; readonly type: 'filter-changed' }
	| { readonly query: string; readonly type: 'query-changed' }
	| { readonly resultId: string; readonly type: 'highlight' }
	| { readonly actionResultId: string; readonly type: 'start-argument-picker' }
	| { readonly type: 'back' };

/** The filter a leading `>` chooses, as VS Code's Quick Open turns into its command palette. */
const PREFIX = '>';

export function createWorkbenchSearchState(): WorkbenchSearchState {
	return { kind: 'closed', nextSessionId: 1 };
}

export function transitionWorkbenchSearch(
	state: WorkbenchSearchState,
	event: WorkbenchSearchEvent,
): WorkbenchSearchState {
	switch (event.type) {
		case 'open':
			return opened(state, event.filter);
		case 'close':
			return { kind: 'closed', nextSessionId: state.nextSessionId };
		case 'filter-changed':
			return state.kind === 'browsing' && event.filter !== state.filter
				? { ...state, ...withFilter(state, event.filter) }
				: state;
		case 'query-changed':
			if (state.kind === 'closed' || event.query === state.query) return state;
			if (state.kind === 'picking-argument') {
				return {
					...state,
					highlightedResultId: null,
					query: event.query,
					queryRevision: state.queryRevision + 1,
				};
			}
			return { ...state, ...withQuery(state, event.query) };
		case 'highlight':
			return state.kind === 'closed' ? state : { ...state, highlightedResultId: event.resultId };
		case 'start-argument-picker':
			return state.kind !== 'browsing'
				? state
				: {
						actionResultId: event.actionResultId,
						highlightedResultId: null,
						kind: 'picking-argument',
						nextSessionId: state.nextSessionId,
						parent: {
							filter: state.filter,
							highlightedResultId: state.highlightedResultId,
							prefixFrom: state.prefixFrom,
							query: state.query,
							queryRevision: state.queryRevision,
						},
						query: '',
						queryRevision: state.queryRevision + 1,
						sessionId: state.sessionId,
					};
		case 'back':
			return state.kind !== 'picking-argument'
				? state
				: {
						...state.parent,
						kind: 'browsing',
						nextSessionId: state.nextSessionId,
						sessionId: state.sessionId,
					};
	}
}

function opened(state: WorkbenchSearchState, filter: WorkbenchSearchFilter): WorkbenchSearchState {
	if (state.kind === 'closed') {
		return {
			filter,
			highlightedResultId: null,
			kind: 'browsing',
			nextSessionId: state.nextSessionId + 1,
			prefixFrom: null,
			query: '',
			queryRevision: 0,
			sessionId: state.nextSessionId,
		};
	}
	const shown = state.kind === 'browsing' ? state : state.parent;
	if (shown.filter === filter) return { kind: 'closed', nextSessionId: state.nextSessionId };
	return {
		...shown,
		...withFilter(shown, filter),
		kind: 'browsing',
		nextSessionId: state.nextSessionId,
		sessionId: state.sessionId,
	};
}

/** Another filter over the same text, less a `>` that chose Actions, from its first row. */
function withFilter(
	shown: WorkbenchSearchSnapshot,
	filter: WorkbenchSearchFilter,
): WorkbenchSearchSnapshot {
	const query = shown.query.startsWith(PREFIX) ? shown.query.slice(PREFIX.length) : shown.query;
	return {
		filter,
		highlightedResultId: null,
		prefixFrom: null,
		query,
		queryRevision: shown.queryRevision + 1,
	};
}

/**
 * New text, from the list's first row. A leading `>` typed outside Actions shows Actions, and
 * deleting it shows the filter it left again.
 */
function withQuery(shown: WorkbenchSearchSnapshot, query: string): WorkbenchSearchSnapshot {
	const next = { highlightedResultId: null, query, queryRevision: shown.queryRevision + 1 };
	const prefixed = query.startsWith(PREFIX);
	if (prefixed && shown.prefixFrom === null && shown.filter !== 'actions') {
		return { ...next, filter: 'actions', prefixFrom: shown.filter };
	}
	if (!prefixed && shown.prefixFrom !== null) {
		return { ...next, filter: shown.prefixFrom, prefixFrom: null };
	}
	return { ...shown, ...next };
}

/** The text a filter matches: in Actions, without the `>` that may have chosen it. */
export function workbenchSearchQuery(filter: WorkbenchSearchFilter, query: string): string {
	return filter === 'actions' && query.startsWith(PREFIX) ? query.slice(PREFIX.length) : query;
}
