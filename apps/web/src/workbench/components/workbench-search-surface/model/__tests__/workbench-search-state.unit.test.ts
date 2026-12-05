import { describe, expect, it } from 'vitest';

import {
	createWorkbenchSearchState,
	transitionWorkbenchSearch,
	workbenchSearchQuery,
	type WorkbenchSearchEvent,
	type WorkbenchSearchState,
} from '../workbench-search-state';

function after(...events: readonly WorkbenchSearchEvent[]): WorkbenchSearchState {
	return events.reduce(transitionWorkbenchSearch, createWorkbenchSearchState());
}

describe('Workbench search state', () => {
	it('opens fresh each time, at the entry filter', () => {
		const state = after(
			{ filter: 'actions', type: 'open' },
			{ query: 'term', type: 'query-changed' },
			{ type: 'close' },
			{ filter: 'all', type: 'open' },
		);

		expect(state).toMatchObject({ filter: 'all', kind: 'browsing', query: '', sessionId: 2 });
	});

	it('closes on the entry of the filter it shows, and keeps the text for another entry', () => {
		const typed = after({ filter: 'all', type: 'open' }, { query: 'term', type: 'query-changed' });

		expect(transitionWorkbenchSearch(typed, { filter: 'all', type: 'open' }).kind).toBe('closed');
		expect(transitionWorkbenchSearch(typed, { filter: 'actions', type: 'open' })).toMatchObject({
			filter: 'actions',
			kind: 'browsing',
			query: 'term',
			sessionId: 1,
		});
	});

	it('turns to Actions on a leading >, and back to its filter as the > goes', () => {
		const prefixed = after(
			{ filter: 'settings', type: 'open' },
			{ query: '>', type: 'query-changed' },
			{ query: '>tab', type: 'query-changed' },
		);
		expect(prefixed).toMatchObject({ filter: 'actions', query: '>tab' });
		if (prefixed.kind !== 'browsing') throw new Error('Expected Search to browse.');
		expect(workbenchSearchQuery(prefixed.filter, prefixed.query)).toBe('tab');

		expect(
			transitionWorkbenchSearch(prefixed, { query: 'tab', type: 'query-changed' }),
		).toMatchObject({ filter: 'settings', query: 'tab' });
		// Choosing a filter takes the > away with it.
		expect(
			transitionWorkbenchSearch(prefixed, { filter: 'all', type: 'filter-changed' }),
		).toMatchObject({ filter: 'all', prefixFrom: null, query: 'tab' });
	});

	it('starts each new text or filter from its first row', () => {
		const highlighted = after(
			{ filter: 'all', type: 'open' },
			{ resultId: 'second', type: 'highlight' },
		);

		expect(
			transitionWorkbenchSearch(highlighted, { query: 'x', type: 'query-changed' }),
		).toMatchObject({ highlightedResultId: null });
		expect(
			transitionWorkbenchSearch(highlighted, { filter: 'actions', type: 'filter-changed' }),
		).toMatchObject({ highlightedResultId: null });
	});

	it('restores the filter, text and highlight it left for an Action’s choice', () => {
		const state = after(
			{ filter: 'actions', type: 'open' },
			{ query: 'tabs', type: 'query-changed' },
			{ resultId: 'orientation', type: 'highlight' },
			{ actionResultId: 'orientation', type: 'start-argument-picker' },
			{ query: 'vertical', type: 'query-changed' },
			{ type: 'back' },
		);

		expect(state).toMatchObject({
			filter: 'actions',
			highlightedResultId: 'orientation',
			kind: 'browsing',
			query: 'tabs',
			queryRevision: 1,
		});
	});
});
