import { workbenchMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { WorkbenchSearchFilter, WorkbenchSearchKind } from '../../../types/workbench-search';
import { formatWorkbenchActionMessage } from '../../../utils/formatWorkbenchActionMessage';
import type { WorkbenchQuickPickRow } from './workbench-quick-pick-row';
import {
	matchWorkbenchSearchOptions,
	type WorkbenchSearchEntry,
	type WorkbenchSearchFindPlace,
	type WorkbenchSearchHeading,
	type WorkbenchSearchKindStatus,
} from './workbench-search-ranking';
import type {
	WorkbenchSearchArgumentOption,
	WorkbenchSearchResult,
} from './workbench-search-result';

/** What Enter or a click on a row of Search does. */
export type WorkbenchSearchChoice =
	| { readonly kind: 'result'; readonly result: WorkbenchSearchResult }
	/** Shows another filter over the same text, as Show All and Search Everything do. */
	| { readonly filter: WorkbenchSearchFilter; readonly kind: 'filter' }
	/** Looks for the text in another place, which takes it from Search. */
	| { readonly kind: 'find'; readonly place: WorkbenchSearchFindPlace }
	| { readonly kind: 'retry'; readonly providerId: string }
	| { readonly kind: 'option'; readonly option: WorkbenchSearchArgumentOption };

/** A list's rows, and what each item does. */
export interface WorkbenchSearchRows {
	readonly choices: ReadonlyMap<string, WorkbenchSearchChoice>;
	readonly rows: readonly WorkbenchQuickPickRow[];
}

interface WorkbenchSearchRowsOptions {
	readonly entries: readonly WorkbenchSearchEntry[];
	readonly intl: IntlShape;
	/** The text as typed, which the lines that found nothing quote. */
	readonly query: string;
}

const SECTION_LABELS: Readonly<
	Record<
		Extract<WorkbenchSearchHeading, { readonly kind: 'section' }>['section'],
		MessageDescriptor
	>
> = {
	actions: workbenchMessages.searchFilterActions,
	agents: workbenchMessages.searchFilterAgents,
	files: workbenchMessages.searchFilterFiles,
	recent: workbenchMessages.searchGroupRecent,
	settings: workbenchMessages.searchFilterSettings,
	suggested: workbenchMessages.searchGroupSuggested,
	top: workbenchMessages.searchGroupTop,
	waiting: workbenchMessages.searchGroupWaiting,
	workspaces: workbenchMessages.searchFilterWorkspaces,
};

const SHOW_ALL: Readonly<Record<WorkbenchSearchKind, MessageDescriptor>> = {
	actions: workbenchMessages.searchShowAllActions,
	agents: workbenchMessages.searchShowAllAgents,
	files: workbenchMessages.searchShowAllFiles,
	settings: workbenchMessages.searchShowAllSettings,
	workspaces: workbenchMessages.searchShowAllWorkspaces,
};

const FIND_IN: Readonly<Record<WorkbenchSearchFindPlace, MessageDescriptor>> = {
	files: workbenchMessages.searchFindInFiles,
	terminal: workbenchMessages.searchFindInTerminal,
};

const NO_MATCH: Readonly<Record<WorkbenchSearchFilter, MessageDescriptor>> = {
	actions: workbenchMessages.searchNoMatchActions,
	agents: workbenchMessages.searchNoMatchAgents,
	all: workbenchMessages.searchNoMatchAll,
	files: workbenchMessages.searchNoMatchFiles,
	settings: workbenchMessages.searchNoMatchSettings,
	workspaces: workbenchMessages.searchNoMatchWorkspaces,
};

/**
 * Search's rows for what it lists. A kind still searching says so in its place, as one that cannot
 * says why.
 */
export function workbenchSearchRows({
	entries,
	intl,
	query,
}: WorkbenchSearchRowsOptions): WorkbenchSearchRows {
	const choices = new Map<string, WorkbenchSearchChoice>();
	const quoted = query.trim();
	const rows = entries.flatMap((entry, index): readonly WorkbenchQuickPickRow[] => {
		switch (entry.kind) {
			case 'heading':
				return [
					{
						buttons: [],
						id: null,
						kind: 'separator',
						label:
							entry.heading.kind === 'category'
								? entry.heading.label
								: intl.formatMessage(SECTION_LABELS[entry.heading.section]),
					},
				];
			case 'no-match':
				return [
					line(
						`no-match-${String(index)}`,
						intl.formatMessage(NO_MATCH[entry.in], { query: quoted }),
					),
				];
			case 'show-all':
				choices.set(`show-all:${entry.of}`, { filter: entry.of, kind: 'filter' });
				return [
					leadingRow(
						`show-all:${entry.of}`,
						'chevron-right',
						intl.formatMessage(SHOW_ALL[entry.of], { count: entry.count }),
					),
				];
			case 'search-all':
				choices.set('search-all', { filter: 'all', kind: 'filter' });
				return [
					leadingRow(
						'search-all',
						'search',
						intl.formatMessage(workbenchMessages.searchSearchAll, {
							count: entry.count,
							query: quoted,
						}),
					),
				];
			case 'find':
				choices.set(`find:${entry.place}`, { kind: 'find', place: entry.place });
				return [
					leadingRow(
						`find:${entry.place}`,
						'search',
						intl.formatMessage(FIND_IN[entry.place], { query: quoted }),
					),
				];
			case 'limited':
				return [
					line(
						'limited',
						intl.formatMessage(workbenchMessages.searchFilesLimited, { count: entry.count }),
					),
				];
			case 'status':
				return statusRows(entry.status, intl, choices);
			case 'result':
				choices.set(entry.result.id, { kind: 'result', result: entry.result });
				return [resultRow(entry, intl)];
		}
	});
	return { choices, rows };
}

/**
 * A kind's status: the line that says it still searches, or that its machine is not connected, or
 * that it failed, with a row that tries again.
 */
function statusRows(
	status: WorkbenchSearchKindStatus,
	intl: IntlShape,
	choices: Map<string, WorkbenchSearchChoice>,
): readonly WorkbenchQuickPickRow[] {
	switch (status.kind) {
		case 'loading':
			return [
				line(
					`status:${status.providerId}`,
					intl.formatMessage(workbenchMessages.searchProviderLoading, {
						provider: status.provider,
					}),
				),
			];
		case 'offline':
			return [
				line(
					'status:offline',
					intl.formatMessage(workbenchMessages.searchFilesOffline, { machine: status.machine }),
				),
			];
		case 'failed':
			choices.set(`retry:${status.providerId}`, { kind: 'retry', providerId: status.providerId });
			return [
				line(
					`status:${status.providerId}`,
					intl.formatMessage(workbenchMessages.searchProviderFailed, {
						provider: status.provider,
					}),
				),
				leadingRow(
					`retry:${status.providerId}`,
					'refresh',
					intl.formatMessage(workbenchMessages.searchProviderRetry),
				),
			];
	}
}

function line(id: string, text: string): WorkbenchQuickPickRow {
	return { id, kind: 'message', text };
}

interface WorkbenchSearchOptionRowsOptions {
	readonly intl: IntlShape;
	/** The choices the picker read; null until it has, or when it has none to offer. */
	readonly options: readonly WorkbenchSearchArgumentOption[] | null;
	readonly query: string;
	/** Why the picker offers no choice yet, as while it reads them. */
	readonly status: string | null;
}

/** The rows of an Action's choice: the options that match, or a line saying why there are none. */
export function workbenchSearchOptionRows({
	intl,
	options,
	query,
	status,
}: WorkbenchSearchOptionRowsOptions): WorkbenchSearchRows {
	const choices = new Map<string, WorkbenchSearchChoice>();
	if (status !== null) {
		return { choices, rows: [{ id: 'option-status', kind: 'message', text: status }] };
	}
	const matched = matchWorkbenchSearchOptions(options ?? [], query);
	if (matched.length === 0 && query.trim().length > 0) {
		const text = intl.formatMessage(workbenchMessages.searchNoMatchOptions, {
			query: query.trim(),
		});
		return { choices, rows: [{ id: 'no-match', kind: 'message', text }] };
	}
	const rows = matched.map(({ match, option }): WorkbenchQuickPickRow => {
		const id = `option:${option.id}`;
		choices.set(id, { kind: 'option', option });
		return {
			buttons: [],
			description: option.description,
			highlights: { description: match.detail, label: match.name },
			id,
			italic: false,
			kind: 'item',
			label: option.label,
		};
	});
	return { choices, rows };
}

/** A row that leads on to more results rather than being one. */
function leadingRow(
	id: string,
	icon: 'chevron-right' | 'refresh' | 'search',
	label: string,
): WorkbenchQuickPickRow {
	return {
		buttons: [],
		highlights: {},
		icon: { kind: 'product', name: icon },
		id,
		italic: false,
		kind: 'item',
		label,
		leads: true,
	};
}

/**
 * A result's row. Matched by its name in the other language, the row shows that name first after its
 * own. One that cannot run says why at its end, where its keys would be; otherwise its own words
 * stand there, as an Agent's state, or else its keys.
 */
function resultRow(
	{ match, result, showsDescription }: Extract<WorkbenchSearchEntry, { readonly kind: 'result' }>,
	intl: IntlShape,
): WorkbenchQuickPickRow {
	const { availability } = result;
	const reason =
		availability.kind === 'disabled' && availability.reason !== undefined
			? formatWorkbenchActionMessage(intl, availability.reason)
			: undefined;
	const detail = showsDescription ? result.description : undefined;
	const alternate = match.alternateName === null ? undefined : result.alternateLabel;
	let description = detail;
	let described = match.detail;
	if (alternate !== undefined) {
		description = detail === undefined ? alternate : `${alternate} · ${detail}`;
		described = match.alternateName ?? [];
	}
	return {
		buttons: [],
		description,
		...(result.dimmed === true ? { dimmed: true } : {}),
		disabled: availability.kind !== 'enabled',
		...(result.kind === 'files' && description !== undefined ? { folderDescription: true } : {}),
		end: reason === undefined ? result.end : { text: reason, tone: 'disabled' },
		highlights: { description: described, label: match.name },
		icon: result.icon,
		id: result.id,
		italic: false,
		keys: reason === undefined && result.end === undefined ? result.shortcut : undefined,
		kind: 'item',
		label: result.label,
	};
}
