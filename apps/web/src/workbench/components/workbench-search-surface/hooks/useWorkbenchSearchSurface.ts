import type { ActionExecution, ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages, type IntlShape } from '@orchbee/i18n';
import type { KeyboardShortcutEvent, KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import { workbenchActionNotAppliedDescriptor } from '../../../actions/workbenchActionNotAppliedDescriptor';
import type { WorkbenchAuthorityNoticeView } from '../../../hooks/useWorkbenchAuthorityNotice';
import type {
	WorkbenchSearchFilter,
	WorkbenchSearchGoToLine,
	WorkbenchSearchKind,
} from '../../../types/workbench-search';
import type { WorkbenchSearchProvider } from '../../../types/workbench-search-provider';
import type { WorkbenchSearchSetting } from '../../../types/workbench-search-settings';
import type { SearchBoxField } from '../components/search-box/SearchBox';
import type { SearchFooterHint } from '../components/search-footer/SearchFooter';
import { movedQuickPickItem, type WorkbenchQuickPickMove } from '../model/movedQuickPickItem';
import { prepareWorkbenchSearchTerminalFind } from '../model/project-workbench-search-catalog';
import { projectWorkbenchSearchSettings } from '../model/projectWorkbenchSearchSettings';
import type { WorkbenchQuickPickListPort } from '../model/workbench-quick-pick-list-port';
import type { WorkbenchQuickPickRow } from '../model/workbench-quick-pick-row';
import { WorkbenchQuickPickViewport } from '../model/WorkbenchQuickPickViewport';
import {
	listWorkbenchSearch,
	type WorkbenchSearchFindPlace,
	type WorkbenchSearchKindStatus,
} from '../model/workbench-search-ranking';
import type {
	WorkbenchSearchArgumentPicker,
	WorkbenchSearchPlace,
	WorkbenchSearchResult,
} from '../model/workbench-search-result';
import {
	workbenchSearchOptionRows,
	workbenchSearchRows,
	type WorkbenchSearchChoice,
} from '../model/workbench-search-rows';
import {
	workbenchSearchQuery,
	type WorkbenchSearchEvent,
	type WorkbenchSearchState,
} from '../model/workbench-search-state';
import { useQuickPickKeys } from './useQuickPickKeys';
import { useWorkbenchSearchArgumentRead } from './useWorkbenchSearchArgumentRead';
import { useWorkbenchSearchCatalog } from './useWorkbenchSearchCatalog';
import {
	useWorkbenchSearchPlaces,
	type WorkbenchSearchPlacesSource,
} from './useWorkbenchSearchPlaces';
import { useWorkbenchSearchProviders } from './useWorkbenchSearchProviders';

interface UseWorkbenchSearchSurfaceOptions {
	readonly argumentPickerForAction: (actionId: string) => WorkbenchSearchArgumentPicker | undefined;
	/** The filter whose window key an event presses, which shows that filter or closes Search. */
	readonly entryFilterOf: (event: KeyboardShortcutEvent) => WorkbenchSearchFilter | null;
	/** The filters the window offers, in order; one filter shows no filter strip. */
	readonly filters: readonly WorkbenchSearchFilter[];
	/**
	 * Shows the File Bar's Search view with a text's results, where a text that matched nothing can
	 * still be found; null where the window opens no files.
	 */
	readonly findInFiles: ((query: string) => void) | null;
	/** The scope in focus, whose copy Search lists of an Action several scopes register. */
	readonly focusScopeId: string | null;
	/** Go to Line, which a leading `:` hands the text to; null where the window opens no files. */
	readonly goToLine: WorkbenchSearchGoToLine | null;
	/** Notes a result chosen, which Search offers again first in this run. */
	readonly onChosen: (resultId: string) => void;
	/** The window's Agents and Workspaces; none where Search lists no places. */
	readonly places: WorkbenchSearchPlacesSource | undefined;
	readonly platform: KeyboardShortcutPlatform;
	readonly providers: readonly WorkbenchSearchProvider[];
	/**
	 * Goes to a place through its prepared Action, which `start` runs, and hands it the keys once it
	 * shows, as the sidebar's rows do.
	 */
	readonly reachPlace: (place: WorkbenchSearchPlace, start: () => ActionExecution) => void;
	/** The results chosen in this run, the latest first. */
	readonly recent: readonly string[];
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** The settings the Settings window shows, in its order. */
	readonly settings: readonly WorkbenchSearchSetting[];
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly state: Exclude<WorkbenchSearchState, { readonly kind: 'closed' }>;
	readonly update: React.Dispatch<WorkbenchSearchEvent>;
}

interface WorkbenchSearchFilterView {
	/**
	 * How many results of the filter's kind match the text, or `…` while they are still coming; null
	 * without text, on All, and for a kind that could not search.
	 */
	readonly count: string | null;
	readonly filter: WorkbenchSearchFilter;
	readonly label: string;
	readonly selected: boolean;
}

interface WorkbenchSearchSurfaceView {
	readonly activeId: string | null;
	readonly busy: boolean;
	readonly busyLabel: string;
	/** How many results the text found, at the field's end; null without text. */
	readonly count: string | null;
	readonly description: string;
	readonly empty: string;
	/** The filters to choose from; null where there is one, and while an Action asks for a choice. */
	readonly filters: readonly WorkbenchSearchFilterView[] | null;
	readonly filtersLabel: string;
	readonly fixedHeight: boolean;
	readonly hints: readonly SearchFooterHint[];
	readonly input: SearchBoxField;
	readonly label: string;
	readonly listId: string;
	readonly listLabel: string;
	readonly liveMessage: string;
	readonly onFilter: (filter: WorkbenchSearchFilter) => void;
	readonly onOpenChange: (open: boolean) => void;
	readonly onPickerBack: () => void;
	/** The choice an Action asks for; null while browsing. */
	readonly picker: { readonly backLabel: string; readonly prompt: string } | null;
	readonly port: WorkbenchQuickPickListPort;
	readonly rows: readonly WorkbenchQuickPickRow[];
	readonly viewport: WorkbenchQuickPickViewport;
}

/** Search moves stop at the list's ends, where results may still be coming. */
const MOVE_MODE = { cycles: false, navigating: false } as const;

/** The first character that goes to a line, as VS Code's Quick Open goes to one of its editor. */
const LINE_PREFIX = ':';

const FILTER_LABELS = {
	actions: workbenchMessages.searchFilterActions,
	agents: workbenchMessages.searchFilterAgents,
	all: workbenchMessages.searchFilterAll,
	files: workbenchMessages.searchFilterFiles,
	settings: workbenchMessages.searchFilterSettings,
	workspaces: workbenchMessages.searchFilterWorkspaces,
} as const;

const PLACEHOLDERS = {
	actions: workbenchMessages.searchInputActions,
	agents: workbenchMessages.searchInputAgents,
	all: workbenchMessages.searchInputAll,
	files: workbenchMessages.searchInputFiles,
	settings: workbenchMessages.searchInputSettings,
	workspaces: workbenchMessages.searchInputWorkspaces,
} as const;

const EMPTY_MESSAGES = {
	actions: workbenchMessages.searchEmptyActions,
	agents: workbenchMessages.searchEmptyAgents,
	all: workbenchMessages.searchEmptyAll,
	files: workbenchMessages.searchEmptyFiles,
	settings: workbenchMessages.searchEmptySettings,
	workspaces: workbenchMessages.searchEmptyWorkspaces,
} as const;

export function useWorkbenchSearchSurface({
	argumentPickerForAction,
	entryFilterOf,
	filters: offered,
	findInFiles,
	focusScopeId,
	goToLine,
	onChosen,
	places,
	platform,
	providers,
	reachPlace,
	recent,
	reportActionOutcome,
	runtime,
	scope,
	settings,
	shortcutLabelForAction,
	state,
	update,
}: UseWorkbenchSearchSurfaceOptions): WorkbenchSearchSurfaceView {
	const intl = useOrchbeeIntl();
	const [liveMessage, setLiveMessage] = React.useState('');
	const [viewport] = React.useState(() => new WorkbenchQuickPickViewport());
	const catalog = useWorkbenchSearchCatalog({
		argumentPickerForAction,
		focusScopeId,
		intl,
		runtime,
		scope,
		shortcutLabelForAction,
	});
	const placeResults = useWorkbenchSearchPlaces({
		actions: catalog.placeActions,
		intl,
		runtime,
		// A window that offers neither Agents nor Workspaces reads no places.
		source: offered.includes('agents') || offered.includes('workspaces') ? places : undefined,
	});
	// The Workspace shown, whose files Search finds unless its machine is not connected.
	const currentWorkspace = placeResults.find(
		(result) => result.kind === 'workspaces' && result.current === true,
	);
	const filesOffline = currentWorkspace?.disconnectedMachine;
	const settingsOffered = offered.includes('settings');
	const settingResults = React.useMemo(
		() =>
			projectWorkbenchSearchSettings({
				intl,
				openSetting: catalog.openSetting,
				runtime,
				// A window that does not offer settings lists none.
				settings: settingsOffered ? settings : [],
			}),
		[catalog.openSetting, intl, runtime, settings, settingsOffered],
	);
	// Files on a machine that is not connected are not searched; their place says why.
	const searchedProviders = React.useMemo(
		() =>
			filesOffline === undefined
				? providers
				: providers.filter((provider) => provider.kind !== 'files'),
		[filesOffline, providers],
	);
	const browsing = state.kind === 'browsing' ? state : state.parent;
	const { filter } = browsing;
	// A leading `:` goes to a line, so it searches nothing; without a text editor the list says so.
	const lineAsked =
		goToLine !== null && state.kind === 'browsing' && state.query.startsWith(LINE_PREFIX);
	const query = lineAsked ? '' : workbenchSearchQuery(filter, browsing.query);
	const providerView = useWorkbenchSearchProviders({
		locale: intl.locale,
		providers: searchedProviders,
		query,
		state,
	});
	const searched = query.trim().length > 0;
	const results = React.useMemo(
		() => [
			...placeResults,
			...catalog.actionResults,
			...settingResults,
			...providerView.runs.flatMap((run) =>
				run.phase === 'ready' ? run.sections.flatMap((section) => section.results) : [],
			),
		],
		[catalog.actionResults, placeResults, providerView.runs, settingResults],
	);
	const statuses = React.useMemo(() => {
		const byKind = new Map<WorkbenchSearchKind, WorkbenchSearchKindStatus>();
		// Before anything is typed, what providers offer comes quietly, and nothing waits for it.
		if (!searched) return byKind;
		for (const run of providerView.runs) {
			const provider = providerView.providersById.get(run.providerId);
			if (provider === undefined || run.phase === 'ready' || byKind.has(provider.kind)) continue;
			byKind.set(provider.kind, {
				kind: run.phase === 'loading' ? 'loading' : 'failed',
				provider: provider.label,
				providerId: provider.id,
			});
		}
		if (filesOffline !== undefined && providers.some((provider) => provider.kind === 'files')) {
			byKind.set('files', { kind: 'offline', machine: filesOffline });
		}
		return byKind;
	}, [filesOffline, providerView, providers, searched]);
	const filesLimited = providerView.runs.some(
		(run) =>
			run.phase === 'ready' &&
			providerView.providersById.get(run.providerId)?.kind === 'files' &&
			run.sections.some((section) => section.limited),
	);
	// Results still coming for what the filter shows keep the count from saying how many there are.
	const pending = [...statuses].some(
		([kind, status]) => status.kind === 'loading' && (filter === 'all' || kind === filter),
	);
	const finds = React.useMemo(() => {
		const findPlaces: WorkbenchSearchFindPlace[] = [];
		if (catalog.terminalFind !== null) findPlaces.push('terminal');
		if (findInFiles !== null) findPlaces.push('files');
		return findPlaces;
	}, [catalog.terminalFind, findInFiles]);
	const listing = React.useMemo(
		() =>
			listWorkbenchSearch({
				filesLimited,
				filter,
				finds,
				offered,
				query,
				recent,
				results,
				statuses,
			}),
		[filesLimited, filter, finds, offered, query, recent, results, statuses],
	);
	const pickerAction =
		state.kind === 'picking-argument'
			? (results.find((result) => result.id === state.actionResultId) ?? null)
			: null;
	const picker =
		pickerAction?.invocation.kind === 'requires-input'
			? (pickerAction.invocation.picker ?? null)
			: null;
	const pickerChoices = useWorkbenchSearchArgumentRead(
		picker,
		state.kind === 'picking-argument' ? `${state.sessionId}:${state.actionResultId}` : null,
	);
	const pickerOptions = pickerChoices?.kind === 'options' ? pickerChoices.options : null;
	const pickerStatus = pickerChoices?.kind === 'status' ? pickerChoices.label : null;
	const pickerQuery = state.kind === 'picking-argument' ? state.query : null;
	const { choices, rows } = React.useMemo(
		() =>
			pickerQuery === null
				? workbenchSearchRows({ entries: lineAsked ? [] : listing.entries, intl, query })
				: workbenchSearchOptionRows({
						intl,
						options: pickerOptions,
						query: pickerQuery,
						status: pickerStatus,
					}),
		[intl, lineAsked, listing, pickerOptions, pickerQuery, pickerStatus, query],
	);
	// Before the keys move it, the highlight starts where the list prefers, else on its first row.
	const highlighted =
		state.highlightedResultId ?? (pickerQuery === null ? listing.preferredId : null);
	const activeId = React.useMemo(() => activeRowId(rows, highlighted), [rows, highlighted]);
	const listId = `workbench-search-results-${String(state.sessionId)}`;

	const runResult = useMemoizedFn((result: WorkbenchSearchResult): void => {
		if (result.availability.kind !== 'enabled') return;
		if (result.invocation.kind === 'requires-input') {
			if (result.invocation.picker !== undefined) {
				update({ actionResultId: result.id, type: 'start-argument-picker' });
			}
			return;
		}
		const { prepared } = result.invocation;
		onChosen(result.id);
		update({ type: 'close' });
		if (result.place !== undefined) {
			reachPlace(result.place, () => runtime.executePrepared(prepared));
			return;
		}
		reportActionOutcome(
			'command-surface',
			() => runtime.executePrepared(prepared),
			workbenchActionNotAppliedDescriptor(prepared.actionId),
		);
	});
	const runOption = useMemoizedFn((input: unknown): void => {
		if (pickerAction?.invocation.kind !== 'requires-input') return;
		const prepared = runtime.prepareInvocation(pickerAction.invocation.unbound, input);
		if (prepared === null) {
			setLiveMessage(intl.formatMessage(workbenchMessages.searchActionsNeedContext));
			return;
		}
		onChosen(pickerAction.id);
		update({ type: 'close' });
		reportActionOutcome(
			'command-surface',
			() => runtime.executePrepared(prepared.invocation),
			workbenchActionNotAppliedDescriptor(prepared.invocation.actionId),
		);
	});
	// The text goes on to the place that looks for it, which takes the keys as Search closes.
	const findElsewhere = useMemoizedFn((place: WorkbenchSearchFindPlace): void => {
		const text = query.trim();
		if (place === 'files') {
			update({ type: 'close' });
			findInFiles?.(text);
			return;
		}
		const prepared =
			catalog.terminalFind === null
				? null
				: prepareWorkbenchSearchTerminalFind(runtime, catalog.terminalFind, text);
		if (prepared === null) {
			setLiveMessage(intl.formatMessage(workbenchMessages.searchActionsNeedContext));
			return;
		}
		update({ type: 'close' });
		reportActionOutcome(
			'command-surface',
			() => runtime.executePrepared(prepared),
			workbenchActionNotAppliedDescriptor(prepared.actionId),
		);
	});
	const accept = useMemoizedFn((rowId: string): void => {
		const choice = choices.get(rowId);
		if (choice === undefined) return;
		switch (choice.kind) {
			case 'filter':
				update({ filter: choice.filter, type: 'filter-changed' });
				return;
			case 'find':
				findElsewhere(choice.place);
				return;
			case 'option':
				runOption(choice.option.input);
				return;
			case 'result':
				runResult(choice.result);
				return;
			case 'retry':
				providerView.retry(choice.providerId);
				return;
		}
	});
	const highlight = useMemoizedFn((rowId: string): void => {
		update({ resultId: rowId, type: 'highlight' });
	});
	const move = useMemoizedFn((moved: WorkbenchQuickPickMove): string | null => {
		const next = movedQuickPickItem(rows, activeId, moved, MOVE_MODE);
		if (next !== null && next !== activeId) highlight(next);
		return next;
	});
	const onListKey = useQuickPickKeys({ activate: highlight, move, platform, viewport });
	const [port] = React.useState<WorkbenchQuickPickListPort>(() => ({
		accept: (rowId) => accept(rowId),
		// Search keeps nothing open behind an Action it runs.
		acceptInBackground: () => undefined,
		activate: (rowId) => highlight(rowId),
		pressButton: () => undefined,
		toggle: () => undefined,
	}));

	const stripShown = state.kind === 'browsing' && offered.length > 1;
	const cycleFilter = (step: 1 | -1): void => {
		const index = offered.indexOf(filter);
		const next = offered[(index + step + offered.length) % offered.length];
		if (next !== undefined) update({ filter: next, type: 'filter-changed' });
	};
	const onKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLInputElement>): void => {
		if (event.nativeEvent.isComposing) return;
		const entry = entryFilterOf(event.nativeEvent);
		if (entry !== null && offered.includes(entry)) {
			event.preventDefault();
			update({ filter: entry, type: 'open' });
			return;
		}
		switch (event.key) {
			case 'Escape':
				event.preventDefault();
				event.stopPropagation();
				update({ type: state.kind === 'picking-argument' ? 'back' : 'close' });
				return;
			case 'Enter':
				event.preventDefault();
				if (activeId !== null) accept(activeId);
				return;
			case 'Tab':
				// The keys stay in the field, where Tab changes the filter rather than the focus.
				event.preventDefault();
				if (stripShown) cycleFilter(event.shiftKey ? -1 : 1);
				return;
			default:
				if (onListKey(event)) event.preventDefault();
		}
	});

	// New text or another filter shows its list from the top; Back shows the browsing list where its
	// highlight is, which the list reveals by itself.
	const listKey = `${state.kind}\u0000${filter}\u0000${state.query}`;
	const shownList = React.useRef({ key: listKey, kind: state.kind });
	React.useLayoutEffect(() => {
		const shown = shownList.current;
		shownList.current = { key: listKey, kind: state.kind };
		if (shown.key === listKey) return;
		if (shown.kind === 'picking-argument' && state.kind === 'browsing') return;
		viewport.scrollToEdge('start');
	}, [listKey, state.kind, viewport]);

	const activeChoice = activeId === null ? undefined : choices.get(activeId);
	const searching = listing.total !== null && pending;
	return {
		activeId,
		busy: state.kind === 'browsing' && pending,
		busyLabel: intl.formatMessage(workbenchMessages.searchSearching),
		count: resultCount(intl, state, listing.total, searching, rows),
		description: intl.formatMessage(workbenchMessages.searchDialogDescription),
		empty: lineAsked
			? intl.formatMessage(workbenchMessages.searchGoToLineWithoutEditor)
			: emptyMessage(intl, state.kind, filter, currentWorkspace?.label),
		filters: stripShown
			? offered.map((each) => ({
					count: each === 'all' ? null : filterCount(each, listing.counts, statuses),
					filter: each,
					label: intl.formatMessage(FILTER_LABELS[each]),
					selected: each === filter,
				}))
			: null,
		filtersLabel: intl.formatMessage(workbenchMessages.searchFiltersLabel),
		fixedHeight: state.kind === 'browsing',
		hints: footerHints(intl, activeChoice, stripShown, state.kind === 'picking-argument'),
		input: {
			'aria-activedescendant': activeId === null ? undefined : `${listId}-${activeId}`,
			'aria-autocomplete': 'list',
			'aria-controls': listId,
			'aria-expanded': true,
			'aria-label': intl.formatMessage(workbenchMessages.searchDialogTitle),
			onChange: (event) => {
				setLiveMessage('');
				const text = event.currentTarget.value;
				// As Quick Open hands a leading `:` on, Search closes for Go to Line, which takes the
				// rest of the text, while a text editor shows.
				if (
					goToLine !== null &&
					state.kind === 'browsing' &&
					text.startsWith(LINE_PREFIX) &&
					goToLine.available()
				) {
					update({ type: 'close' });
					goToLine.open(text.slice(LINE_PREFIX.length));
					return;
				}
				update({ query: text, type: 'query-changed' });
			},
			onKeyDown,
			placeholder:
				state.kind === 'picking-argument' && picker !== null
					? picker.placeholder
					: intl.formatMessage(PLACEHOLDERS[filter]),
			role: 'combobox',
			type: 'text',
			value: state.query,
		},
		label: intl.formatMessage(workbenchMessages.searchDialogTitle),
		listId,
		listLabel: intl.formatMessage(workbenchMessages.searchResultsLabel),
		liveMessage,
		onFilter: (next) => update({ filter: next, type: 'filter-changed' }),
		onOpenChange: (open) => {
			if (!open) update({ type: 'close' });
		},
		onPickerBack: () => update({ type: 'back' }),
		picker:
			state.kind === 'picking-argument' && picker !== null
				? {
						backLabel: intl.formatMessage(workbenchMessages.searchFooterBack),
						prompt: picker.prompt,
					}
				: null,
		port,
		rows,
		viewport,
	};
}

/** What a list with no rows says: in the Files filter, which Workspace a name is looked for in. */
function emptyMessage(
	intl: IntlShape,
	kind: Exclude<WorkbenchSearchState, { readonly kind: 'closed' }>['kind'],
	filter: WorkbenchSearchFilter,
	workspace: string | undefined,
): string {
	if (kind !== 'browsing') return intl.formatMessage(workbenchMessages.quickInputNoMatches);
	if (filter === 'files' && workspace !== undefined) {
		return intl.formatMessage(workbenchMessages.searchEmptyFilesIn, { workspace });
	}
	return intl.formatMessage(EMPTY_MESSAGES[filter]);
}

/** A filter's count: `…` while its results come, none once they could not, else how many matched. */
function filterCount(
	kind: WorkbenchSearchKind,
	counts: ReadonlyMap<WorkbenchSearchKind, number> | null,
	statuses: ReadonlyMap<WorkbenchSearchKind, WorkbenchSearchKindStatus>,
): string | null {
	const status = statuses.get(kind);
	if (status?.kind === 'loading') return '…';
	if (status !== undefined) return null;
	const count = counts?.get(kind);
	return count === undefined ? null : String(count);
}

/** The item the highlight names while it can take it, or else the first that can. */
function activeRowId(
	rows: readonly WorkbenchQuickPickRow[],
	highlighted: string | null,
): string | null {
	let first: string | null = null;
	for (const row of rows) {
		if (row.kind !== 'item' || row.disabled === true) continue;
		if (row.id === highlighted) return row.id;
		first ??= row.id;
	}
	return first;
}

/** How many results the text found, as the field's end says it; null before anything is typed. */
function resultCount(
	intl: IntlShape,
	state: Exclude<WorkbenchSearchState, { readonly kind: 'closed' }>,
	total: number | null,
	searching: boolean,
	rows: readonly WorkbenchQuickPickRow[],
): string | null {
	if (state.kind === 'picking-argument') {
		if (state.query.trim().length === 0) return null;
		const options = rows.filter((row) => row.kind === 'item').length;
		return intl.formatMessage(workbenchMessages.searchResultsCount, { count: options });
	}
	if (total === null) return null;
	return searching
		? intl.formatMessage(workbenchMessages.searchSearching)
		: intl.formatMessage(workbenchMessages.searchResultsCount, { count: total });
}

/** The keys Search answers to now; Enter says what it does to the selected row. */
function footerHints(
	intl: IntlShape,
	choice: WorkbenchSearchChoice | undefined,
	filters: boolean,
	picking: boolean,
): readonly SearchFooterHint[] {
	const hint = (keys: readonly string[], label: MessageOf): SearchFooterHint => ({
		keys,
		label: intl.formatMessage(label),
	});
	const verb = choice === undefined ? null : enterVerb(choice);
	return [
		hint(['↑', '↓'], workbenchMessages.searchFooterSelect),
		...(verb === null ? [] : [hint(['Enter'], verb)]),
		...(filters ? [hint(['Tab'], workbenchMessages.searchFooterFilter)] : []),
		hint(
			['Esc'],
			picking ? workbenchMessages.searchFooterBack : workbenchMessages.searchFooterClose,
		),
	];
}

type MessageOf = (typeof workbenchMessages)[keyof typeof workbenchMessages];

function enterVerb(choice: WorkbenchSearchChoice): MessageOf {
	switch (choice.kind) {
		case 'filter':
			return choice.filter === 'all'
				? workbenchMessages.searchFooterSearchAll
				: workbenchMessages.searchFooterShowAll;
		case 'find':
			return workbenchMessages.searchFooterFind;
		case 'option':
			return workbenchMessages.searchFooterConfirm;
		case 'result':
			switch (choice.result.kind) {
				case 'agents':
					return workbenchMessages.searchFooterGoToAgent;
				case 'files':
					return workbenchMessages.searchFooterOpenFile;
				case 'settings':
					return workbenchMessages.searchFooterOpenSetting;
				case 'workspaces':
					return workbenchMessages.searchFooterSwitchWorkspace;
				default:
					return workbenchMessages.searchFooterRun;
			}
		case 'retry':
			return workbenchMessages.searchProviderRetry;
	}
}
