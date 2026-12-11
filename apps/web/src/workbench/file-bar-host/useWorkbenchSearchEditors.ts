import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileTabId,
	type FileOverlayStore,
	type FileTab,
	type FileTabContents,
	type FileTabSearch,
} from '../../file-overlay';
import {
	DEFAULT_CONTEXT_LINES,
	DEFAULT_SEARCH_EDITOR_CONFIG,
	SearchEditor,
	searchNeedsDetails,
	type SearchViews,
} from '../../file-search';
import { SEARCH_EDITOR_OPEN_ACTION_IDS } from '../../file-search-actions';
import type { FileSessionRegistry } from '../../file-session';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchSearchEditorsOptions {
	/** The Workbench's own scope, where the Actions resolve. */
	readonly actionScope: ActionScope;
	/** The content behind a Workspace's tabs; null without file sessions. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'heldSearchSeed' | 'openEditor' | 'searchSeed' | 'typedRuntime' | 'workspaceTabs'
	>;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The window's Search view, once the File Bar's chunk has loaded. */
	readonly searchViews: SearchViews | null;
	/** The Client's file sessions; without them no search editor opens. */
	readonly sessions: FileSessionRegistry | null;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

interface WorkbenchSearchEditorsView {
	/** Whether the shown overlay's active tab is a search editor. */
	readonly active: () => boolean;
	/**
	 * Moves that search editor to the match after or before the one selected, with the keys, and
	 * answers whether there is one.
	 */
	readonly goToMatch: (direction: 'next' | 'previous') => boolean;
	/** Open New Search Editor in the Search view's title. */
	readonly openNew: () => void;
	/** Open in editor below the Search view's boxes. */
	readonly openResults: () => void;
}

type SearchEditorOpenCommand = keyof typeof SEARCH_EDITOR_OPEN_ACTION_IDS;

type SearchViewState = NonNullable<SearchViews['current']>['search']['state'];

// VS Code parity: search.action.openNewEditor, search.action.openNewEditorFromView,
// search.action.openEditor, search.action.openInEditor and search.action.openNewEditorToSide.
const COMMANDS: readonly {
	readonly command: SearchEditorOpenCommand;
	readonly title: ActionMessageDescriptor;
}[] = [
	{ command: 'newEditor', title: fileSearchMessages.editorNew },
	{ command: 'newEditorFromView', title: fileSearchMessages.editorOpenNew },
	{ command: 'open', title: fileSearchMessages.editorOpen },
	{ command: 'openResults', title: fileSearchMessages.editorOpenResults },
	{ command: 'openToSide', title: fileSearchMessages.editorOpenToSide },
];

const CATEGORY = { id: 'search-editor', title: fileSearchMessages.editorCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

function isSearchEditor({ input }: FileTab): boolean {
	return input.kind === 'search-editor' || input.kind === 'search-file';
}

/** The lowest number that no search editor of the row has. */
function nextNumber(tabs: readonly FileTab[]): number {
	const taken = new Set(
		tabs.map(({ input }) => (input.kind === 'search-editor' ? input.number : null)),
	);
	let number = 1;
	while (taken.has(number)) number += 1;
	return number;
}

function inSearchView(element: Element | null): boolean {
	return (element?.closest('[data-slot="file-search"]') ?? null) !== null;
}

/**
 * VS Code's commands that open a search editor, for the shown Workspace: a new one, which takes the
 * Search view's search, the text selected in the overlay's editor while that editor has the keys
 * standing in for the view's search text; the one active last, which takes the selected text; and
 * one that runs the Search view's last search again. The search box takes the keys. Focus Next and
 * Previous Search Result move through the active tab's search editor ahead of the Search view.
 */
export function useWorkbenchSearchEditors({
	actionScope,
	contentsOf,
	fileOverlay: { heldSearchSeed, openEditor, searchSeed, typedRuntime, workspaceTabs },
	reportActionOutcome,
	searchViews,
	sessions,
	workspaceId,
}: UseWorkbenchSearchEditorsOptions): WorkbenchSearchEditorsView {
	const modelOf = (id: string, tabId: string): SearchEditor['model'] | null => {
		const editor = contentsOf(id, workspaceTabs(id).store)?.searchEditor(tabId);
		return editor instanceof SearchEditor ? editor.model : null;
	};
	const activeTab = (): FileTab | undefined => {
		if (workspaceId === null) return undefined;
		const { mode, tabs } = workspaceTabs(workspaceId).store.state.getState();
		if (mode.kind === 'closed') return undefined;
		return tabs.tabs.find((tab) => tab.id === tabs.activeId && isSearchEditor(tab));
	};
	const openNew = (id: string, search: FileTabSearch): void => {
		const { tabs } = workspaceTabs(id).store.state.getState().tabs;
		const input = { kind: 'search-editor', number: nextNumber(tabs), search } as const;
		openEditor(id, input);
		const model = modelOf(id, fileTabId(input, undefined));
		if (search.pattern !== '') void model?.search();
		model?.focus('search', true);
	};
	const openLast = (id: string, selected: string): void => {
		const { recent, tabs } = workspaceTabs(id).store.state.getState().tabs;
		const searchEditors = tabs.filter(isSearchEditor);
		const last = recent
			.flatMap((tabId) => searchEditors.find((tab) => tab.id === tabId) ?? [])
			.at(0);
		const input = last?.input;
		if (last === undefined || (input?.kind !== 'search-editor' && input?.kind !== 'search-file')) {
			openNew(id, newSearch(selected));
			return;
		}
		// It opens where it read its files.
		openEditor(id, input, true, last);
		const model = modelOf(id, last.id);
		// VS Code's replaces what its box held even where nothing is selected.
		model?.update({ pattern: selected });
		if (selected !== '') void model?.search();
		model?.focus('search', true);
	};
	const newSearch = (pattern: string): FileTabSearch => ({
		...DEFAULT_SEARCH_EDITOR_CONFIG,
		contextLines: DEFAULT_CONTEXT_LINES,
		pattern,
	});
	const searchOfView = () => searchViews?.current?.search.state ?? null;
	/** What a search editor takes of what the view keeps its search to: it cannot keep to changed files. */
	const onlyOfView = ({ input: { only } }: SearchViewState): FileTabSearch['only'] =>
		only === 'open-editors' ? only : null;
	/**
	 * What a new search editor searches for: the text selected in the overlay's editor while that
	 * editor has the keys, else the Search view's search text, else, as VS Code's, the selected text.
	 */
	const newPattern = (view: SearchViewState | null): string => {
		const held = heldSearchSeed()?.text ?? '';
		if (held !== '') return held;
		const viewed = view?.input.pattern ?? '';
		return viewed === '' ? (searchSeed()?.text ?? '') : viewed;
	};
	/** A new search editor's search: what the Search view's boxes and toggles hold, for `newPattern`. */
	const newSearchOfView = (view: SearchViewState | null): FileTabSearch => {
		const pattern = newPattern(view);
		return view === null
			? newSearch(pattern)
			: {
					...newSearch(pattern),
					...view.input,
					only: onlyOfView(view),
					pattern,
					showDetails: searchNeedsDetails(view.input),
				};
	};
	const run = useMemoizedFn((command: SearchEditorOpenCommand): void => {
		if (workspaceId === null) return;
		const view = searchOfView();
		switch (command) {
			// Unlike VS Code's, whose button takes the view's files and toggles alone and the others
			// nothing of the view, each takes the view's whole search.
			case 'newEditor':
			case 'newEditorFromView':
			case 'openToSide':
				openNew(workspaceId, newSearchOfView(view));
				break;
			case 'open':
				openLast(workspaceId, searchSeed()?.text ?? '');
				break;
			case 'openResults': {
				if (view === null || view.searched === null) return;
				const { excludes, includes } = view.input;
				const search = { ...view.searched, excludes, includes, only: onlyOfView(view) };
				openNew(workspaceId, {
					...search,
					contextLines: DEFAULT_CONTEXT_LINES,
					showDetails: searchNeedsDetails(search),
				});
				break;
			}
		}
	});
	const availability = useMemoizedFn(
		(
			command: SearchEditorOpenCommand,
			{ source }: ActionAvailabilityContext,
		): ActionAvailability => {
			switch (command) {
				case 'newEditor':
				case 'open':
				case 'openToSide':
					return ENABLED;
				case 'newEditorFromView':
					return source === 'command-surface' ? HIDDEN : ENABLED;
				case 'openResults': {
					// Its keys are VS Code's while its Search view has focus.
					if (source === 'keyboard' && !inSearchView(document.activeElement)) return HIDDEN;
					const view = searchOfView();
					return view !== null && view.fileCount > 0 && view.searched !== null ? ENABLED : HIDDEN;
				}
			}
		},
	);
	React.useEffect(() => {
		if (sessions === null || workspaceId === null) return undefined;
		const registrations = COMMANDS.map(({ command, title }) =>
			typedRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => workspaceId,
						mode: 'foreground',
					},
					getAvailability: (context) => availability(command, context),
					handler: {
						execute: (context) => {
							context.markCommitted();
							run(command);
							return COMPLETED;
						},
					},
					id: SEARCH_EDITOR_OPEN_ACTION_IDS[command],
					input: noActionInput,
					title,
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, availability, run, sessions, typedRuntime, workspaceId]);
	const press = (command: SearchEditorOpenCommand): void => {
		reportActionOutcome('button', () =>
			typedRuntime.execute(SEARCH_EDITOR_OPEN_ACTION_IDS[command], undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	};
	const active = useMemoizedFn(() => activeTab() !== undefined);
	const goToMatch = useMemoizedFn((direction: 'next' | 'previous'): boolean => {
		const tab = activeTab();
		if (tab === undefined || workspaceId === null) return false;
		modelOf(workspaceId, tab.id)?.goToMatch(direction);
		return true;
	});
	const openNewFromView = useMemoizedFn(() => press('newEditorFromView'));
	const openResults = useMemoizedFn(() => press('openResults'));
	return React.useMemo(
		() => ({ active, goToMatch, openNew: openNewFromView, openResults }),
		[active, goToMatch, openNewFromView, openResults],
	);
}
