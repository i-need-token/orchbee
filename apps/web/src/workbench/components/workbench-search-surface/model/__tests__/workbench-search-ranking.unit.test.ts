import type { PreparedActionInvocation } from '@orchbee/actions';
import { describe, expect, it } from 'vitest';

import {
	WORKBENCH_SEARCH_FILTERS,
	type WorkbenchSearchKind,
} from '../../../../types/workbench-search';
import {
	listWorkbenchSearch,
	matchWorkbenchSearchOptions,
	type WorkbenchSearchEntry,
	type WorkbenchSearchKindStatus,
} from '../workbench-search-ranking';
import type { WorkbenchSearchResult } from '../workbench-search-result';

const prepared: PreparedActionInvocation = {
	actionId: 'test',
	invocation: { scope: { id: 'test', parent: null }, source: 'command-surface' },
};

let order = 0;

function result(
	id: string,
	label: string,
	overrides: Partial<WorkbenchSearchResult> = {},
): WorkbenchSearchResult {
	order += 1;
	return {
		actionId: id,
		aliases: [],
		availability: { kind: 'enabled' },
		groupId: 'view',
		groupLabel: 'View',
		groupOrder: 0,
		icon: { kind: 'product', name: 'action' },
		id,
		invocation: { kind: 'ready', prepared },
		kind: 'actions',
		label,
		order,
		providerId: 'actions',
		...overrides,
	};
}

/** What each row shows, in order: a heading's section, a result's id, or another row's kind. */
function shown(entries: readonly WorkbenchSearchEntry[]): readonly string[] {
	return entries.map((entry) => {
		switch (entry.kind) {
			case 'heading':
				return entry.heading.kind === 'section'
					? `# ${entry.heading.section}`
					: `# ${entry.heading.label}`;
			case 'result':
				return entry.result.id;
			case 'show-all':
				return `show all ${String(entry.count)} ${entry.of}`;
			case 'search-all':
				return `search all ${String(entry.count)}`;
			case 'no-match':
				return `no match in ${entry.in}`;
			case 'find':
				return `find in ${entry.place}`;
			case 'status':
				return entry.status.kind === 'offline'
					? `offline ${entry.status.machine}`
					: `${entry.status.kind} ${entry.status.provider}`;
			case 'limited':
				return `first ${String(entry.count)}`;
		}
	});
}

/** A kind whose provider still searches. */
function searching(
	kind: WorkbenchSearchKind,
): ReadonlyMap<WorkbenchSearchKind, WorkbenchSearchKindStatus> {
	return new Map([[kind, { kind: 'loading', provider: kind, providerId: kind }]]);
}

function list(
	results: readonly WorkbenchSearchResult[],
	options: Partial<Parameters<typeof listWorkbenchSearch>[0]> = {},
) {
	return listWorkbenchSearch({
		filesLimited: false,
		filter: 'all',
		finds: [],
		offered: WORKBENCH_SEARCH_FILTERS,
		query: '',
		recent: [],
		results,
		statuses: new Map(),
		...options,
	});
}

describe('Workbench search ranking', () => {
	it('puts the best result first in All, then each kind in its place, a few of each', () => {
		const results = [
			result('setting', 'Tab Width', { kind: 'settings' }),
			result('grey', 'Tab Grey', { availability: { kind: 'disabled' } }),
			...['a', 'b', 'c', 'd', 'e'].map((letter) => result(letter, `Tab ${letter}`)),
			result('file', 'tab.ts', { kind: 'files' }),
			result('exact', 'Tab', { kind: 'settings' }),
		];

		expect(shown(list(results, { query: 'tab' }).entries)).toEqual([
			'# top',
			'exact',
			'# actions',
			'a',
			'b',
			'c',
			'd',
			'show all 5 actions',
			'# settings',
			'setting',
			'# files',
			'file',
		]);
	});

	it('shows a result that cannot run only where the text matches it, after those that can', () => {
		const results = [
			result('grey', 'Split', { availability: { kind: 'disabled' } }),
			result('ready', 'Split Down'),
		];

		expect(shown(list(results, { filter: 'actions' }).entries)).toEqual(['# View', 'ready']);
		const searched = list(results, { filter: 'actions', query: 'split' });
		expect(shown(searched.entries)).toEqual(['ready', 'grey']);
		expect(searched.total).toBe(1);
	});

	it('breaks a tie by what was chosen in this run, then by the shorter name', () => {
		const results = [result('long', 'Open Folder'), result('short', 'Open')];

		expect(shown(list(results, { filter: 'actions', query: 'op' }).entries)).toEqual([
			'short',
			'long',
		]);
		expect(
			shown(list(results, { filter: 'actions', query: 'op', recent: ['long'] }).entries),
		).toEqual(['long', 'short']);
	});

	it('offers what was chosen in this run, then suggestions, before anything is typed', () => {
		const results = [
			result('chosen', 'Close Tab'),
			result('first', 'Start Agent', { suggestion: 0 }),
			result('second', 'Settings', { suggestion: 1 }),
			result('grey', 'Split', { availability: { kind: 'disabled' }, suggestion: 2 }),
		];

		expect(shown(list(results, { recent: ['second', 'chosen', 'grey'] }).entries)).toEqual([
			'# recent',
			'second',
			'chosen',
			'# suggested',
			'first',
		]);
	});

	it('offers the Agents that wait first, then what was used, leaving out what is in use', () => {
		const results = [
			result('done', 'Done Agent', { kind: 'agents', waiting: 2 }),
			result('prompt', 'Prompt Agent', { kind: 'agents', waiting: 0 }),
			result('here', 'Current Workspace', { current: true, kind: 'workspaces' }),
			result('there', 'Other Workspace', { kind: 'workspaces' }),
			result('settings', 'Settings', { suggestion: 0 }),
		];

		expect(
			shown(list(results, { recent: ['here', 'prompt', 'there', 'settings'] }).entries),
		).toEqual(['# waiting', 'prompt', 'done', '# recent', 'there', 'settings']);
		// Searched, an Agent that waits goes before one used more recently.
		expect(
			shown(
				list(results, { filter: 'agents', query: 'agent', recent: ['done', 'prompt'] }).entries,
			),
		).toEqual(['prompt', 'done']);
	});

	it('lists the current Workspace first, then those shown latest, highlighting the one before', () => {
		const results = [
			result('first', 'First', { kind: 'workspaces' }),
			result('second', 'Second', { kind: 'workspaces' }),
			result('here', 'Here', { current: true, kind: 'workspaces' }),
		];
		const listing = list(results, { filter: 'workspaces', recent: ['here', 'second'] });

		expect(shown(listing.entries)).toEqual(['here', 'second', 'first']);
		expect(listing.preferredId).toBe('second');
	});

	it('says a filter found nothing and offers every kind or other places, or that results are coming', () => {
		const results = [
			result('action', 'Close Tab'),
			result('setting', 'Font', { kind: 'settings' }),
		];

		expect(shown(list(results, { filter: 'settings', query: 'close' }).entries)).toEqual([
			'no match in settings',
			'search all 1',
		]);
		expect(
			shown(list(results, { filter: 'settings', offered: ['settings'], query: 'close' }).entries),
		).toEqual(['no match in settings']);
		expect(
			shown(
				list(results, { filter: 'settings', query: 'close', statuses: searching('settings') })
					.entries,
			),
		).toEqual(['loading settings']);
		expect(shown(list(results, { query: 'zzz' }).entries)).toEqual(['no match in all']);
		expect(shown(list(results, { finds: ['terminal', 'files'], query: 'zzz' }).entries)).toEqual([
			'no match in all',
			'find in terminal',
			'find in files',
		]);
		expect(
			shown(
				list(results, { finds: ['terminal'], query: 'zzz', statuses: searching('files') }).entries,
			),
		).toEqual(['# files', 'loading files']);
		expect(shown(list(results, { query: 'close', statuses: searching('files') }).entries)).toEqual([
			'# top',
			'action',
			'# files',
			'loading files',
		]);
	});

	// Files take a line typed after a file's name as their own, and a typed path names its file.
	it('matches a result by its own part of the text, and lists what the text names first, wholly', () => {
		const results = [
			result('action', 'Notes'),
			result('found', 'notes', { kind: 'files', path: 'notes', query: 'notes' }),
			result('named', 'notes.txt', {
				description: 'C:\\outside',
				kind: 'files',
				named: true,
				query: 'notes',
			}),
		];
		const listing = list(results, { query: 'notes:3' });

		expect(shown(listing.entries)).toEqual(['# files', 'named', 'found']);
		expect(listing.entries[1]).toMatchObject({
			match: { detail: [[0, 10]], name: [[0, 9]] },
		});
	});

	it('matches an Action’s options by their names and words, best first', () => {
		const options = [
			{ id: 'horizontal', input: {}, keywords: ['top'], label: 'Horizontal tabs' },
			{ id: 'vertical', input: {}, keywords: ['left'], label: 'Vertical tabs' },
		];

		expect(matchWorkbenchSearchOptions(options, 'left').map(({ option }) => option.id)).toEqual([
			'vertical',
		]);
		expect(matchWorkbenchSearchOptions(options, 'ver').map(({ option }) => option.id)).toEqual([
			'vertical',
		]);
	});
});
