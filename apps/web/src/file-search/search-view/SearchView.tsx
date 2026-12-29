import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress } from '@orchbee/ui/components';
import { useMemo, useRef, type KeyboardEvent, type ReactNode, type Ref } from 'react';

import type { FileOverlayGitDecorations, FileOverlayOpenFile } from '../../file-overlay';
import { FILE_SEARCH_ACTION_IDS, SEARCH_EDITOR_OPEN_ACTION_IDS } from '../../file-search-actions';
import type { FileResource, FileWorkspaceSession } from '../../file-session';
import {
	VIRTUAL_TREE_ROW_HEIGHT,
	VirtualTree,
	VirtualTreeMenu,
	type VirtualTreeRow,
	type VirtualTreeRowState,
	type VirtualTreeSurface,
} from '../../virtual-tree';
import { useWorkbenchKeyboardScope } from '../../workbench-keyboard-scopes';
import type { TextSearchInput } from '../model';
import { searchErrorText } from '../search-widgets';
import type { TextSearchReplaceBox, TextSearchTrigger } from '../text-search';
import { SearchHeader } from './components/search-header/SearchHeader';
import { SearchInputs } from './components/search-inputs/SearchInputs';
import { SearchMessages } from './components/search-messages/SearchMessages';
import { SearchResultRow } from './components/search-result-row/SearchResultRow';
import { useSearchActions } from './hooks/useSearchActions';
import { useSearchDismiss } from './hooks/useSearchDismiss';
import { useSearchDrag } from './hooks/useSearchDrag';
import { useSearchFind } from './hooks/useSearchFind';
import { useSearchFocus } from './hooks/useSearchFocus';
import { useSearchGlobs } from './hooks/useSearchGlobs';
import { useSearchMenu, type SearchReportActionOutcome } from './hooks/useSearchMenu';
import { useSearchOpen } from './hooks/useSearchOpen';
import { useSearchReplace } from './hooks/useSearchReplace';
import { useSearchResultsTree } from './hooks/useSearchResultsTree';
import { useSearchRowActions } from './hooks/useSearchRowActions';
import { useSearchViewKeys } from './hooks/useSearchViewKeys';
import { useSearchViewModel } from './hooks/useSearchViewModel';
import type { SearchViews } from './model/SearchViews';
import type { SearchTreeItem } from './types/search-tree-item';
import type { SearchViewFindRequest } from './types/search-view-find';
import type { SearchViewFocus } from './types/search-view-focus';
import type {
	SearchViewEditors,
	SearchViewNotifications,
	SearchViewQuestions,
	SearchViewTerminals,
} from './types/search-view-ports';
import { searchReplaceState } from './utils/searchReplaceState';
import styles from './SearchView.module.css';

/** The result rows, as high as every list row, which also leave one row of room below the last. */
const ROW_HEIGHT = VIRTUAL_TREE_ROW_HEIGHT;

export interface SearchViewProps {
	/** Where the view's Actions register. */
	readonly actionRuntime: ActionRuntime;
	/** The scope the view's own scope nests in, where it runs the overlay's open Action. */
	readonly actionScope: ActionScope;
	/** The file the overlay's active tab shows, which a replace opens its next match in; null for none. */
	readonly activeFile: FileResource | null;
	/** Whether Source Control lists changed files. */
	readonly changes: boolean;
	/** Opens search editors. */
	readonly editors: SearchViewEditors;
	/** The latest ask of a command outside the view, which the view takes once it can search. */
	readonly find: SearchViewFindRequest | null;
	/** Git's decorations of the Workspace's files, which the results show; null while there are none. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	/** Where a replace reports the files it could not replace in. */
	readonly notifications: SearchViewNotifications;
	/** Opens a match in the file overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** Which platform's keys the results answer to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Where Replace All asks before it replaces. */
	readonly questions: SearchViewQuestions;
	/** Receives what moves focus into the view. */
	readonly ref?: Ref<SearchViewFocus> | undefined;
	/** Runs an Action chosen from the results' menu and says its refusal or failure. */
	readonly reportActionOutcome: SearchReportActionOutcome;
	/**
	 * Gives the keys back to the current terminal, or to what covers it, as Escape does once the view
	 * has nothing to stop.
	 */
	readonly returnToTerminal: () => void;
	/** Shows the Explorer with a file of the results selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/** The active Workspace's file session; null while there is none to search. */
	readonly session: FileWorkspaceSession | null;
	/** The keys bound to an Action, which its button's tooltip shows; undefined for none. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/** Whether the File Bar shows the view, which a search that follows the root waits for. */
	readonly shown: boolean;
	/** The surface the results stand on, which their sticky rows paint. */
	readonly surface: VirtualTreeSurface;
	/** The current terminal, which takes the paths of found files. */
	readonly terminals: SearchViewTerminals;
	/** The window's Search view, which keeps what it shows while the File Bar hides it. */
	readonly views: SearchViews;
}

/** A row's inline button's name: VS Code's command title with its key. */
function withKey(label: string, key: string | undefined): string {
	return key === undefined ? label : `${label} (${key})`;
}

/**
 * The File Bar's Search view, VS Code's: its title Actions, Toggle Replace where the files can be
 * written, the search box with Match Case, Match Whole Word and Use Regular Expression, the replace
 * box with Preserve Case and Replace All, files to include and exclude behind Toggle Search Details,
 * the messages that count the results, say why there are none or what Replace All replaced, and the
 * results, which stream in as the search finds them, the open tabs' text first, and open a match in
 * the file overlay at its place, also as the keys move the selection along. Rows can be dismissed,
 * copied and dragged, and narrow the search from their menu, and while the replace box shows, they
 * show what replaces each match and offer Replace or Replace All. The results open in a search editor
 * too, as does an empty one for the files the boxes name. Escape stops a running search, and once
 * nothing runs gives the keys back to the current terminal. VS Code's keys move between the boxes
 * and the results, toggle the options and the details, and replace from the results, Find in Files,
 * Replace in Files and Find in Folder fill the boxes as they show the view, Focus Next and Previous
 * Search Result open its matches, and Quick Open's quick search goes on in it.
 */
export function SearchView({
	actionRuntime,
	actionScope,
	activeFile,
	changes,
	editors,
	find,
	gitDecorations,
	notifications,
	openFile,
	platform,
	questions,
	ref,
	reportActionOutcome,
	returnToTerminal,
	revealInExplorer,
	session,
	shortcutLabelForAction,
	shown,
	surface,
	terminals,
	views,
}: SearchViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = useRef<HTMLDivElement>(null);
	const searchBoxReference = useRef<HTMLTextAreaElement>(null);
	const replaceBoxReference = useRef<HTMLTextAreaElement>(null);
	const includesBoxReference = useRef<HTMLInputElement>(null);
	const excludesBoxReference = useRef<HTMLInputElement>(null);
	const treeReference = useRef<HTMLDivElement>(null);
	const { detailsShown, input, layout, model, replace, search, state } = useSearchViewModel(
		views,
		shown,
	);
	const resultsTree = useSearchResultsTree(model?.tree ?? null, treeReference);
	const rules = search?.rules ?? null;
	const root = state?.root ?? null;
	const hasResults = (state?.fileCount ?? 0) > 0;
	const focus = useSearchFocus(ref, searchBoxReference, treeReference, hasResults);
	const open = useSearchOpen({
		activeFile,
		model: resultsTree.model,
		openFile,
		replacement: searchReplaceState(search, state).replacement,
		rules,
		scope: actionScope,
		search,
		session,
	});
	const actions = useSearchActions(actionRuntime, actionScope);
	const replacing = useSearchReplace({
		actions,
		model: resultsTree.model,
		notifications,
		open: open.open,
		questions,
		resultRows: resultsTree.rows,
		search,
		state,
		treeReference,
	});
	const treeKeyboardScope = useMemo(
		() => ({ actionScope: actions.scope, widget: 'search' }),
		[actions.scope],
	);
	const setDetailsShown = useMemoizedFn((next: boolean) => model?.showDetails(next));
	const keys = useSearchViewKeys({
		detailsShown,
		excludesBoxReference,
		includesBoxReference,
		input,
		model: resultsTree.model,
		platform,
		replace,
		replaceBoxReference,
		search,
		searchBoxReference,
		setDetailsShown,
		treeReference,
	});
	// The view's keys resolve in its own scope, where its Actions register.
	useWorkbenchKeyboardScope(rootReference, {
		actionScope: actions.scope,
		kind: 'file-bar',
		yields: keys.yields,
	});
	const showDetails = useMemoizedFn(() => setDetailsShown(true));
	const globs = useSearchGlobs({ search, searchBoxReference, showDetails });
	const dismiss = useSearchDismiss({
		model: resultsTree.model,
		openPreview: open.openUnfocused,
		resultRows: resultsTree.rows,
		search,
		treeReference,
	});
	useSearchRowActions({
		actions,
		dismiss,
		globs,
		model: resultsTree.model,
		openWithCursors: open.openWithCursors,
		resultRows: resultsTree.rows,
		revealInExplorer,
		rules,
		state,
		terminals,
	});
	const dragAndDrop = useSearchDrag(rules, session);
	const menu = useSearchMenu({
		actions,
		report: reportActionOutcome,
		shortcutLabelForAction,
		terminals,
		treeReference,
	});
	const openMatch = useMemoizedFn((direction: 'next' | 'previous') => {
		const match = model?.tree.selectMatch(direction) ?? null;
		if (match !== null) open.openMatch(match);
	});
	useSearchFind({
		find,
		openMatch,
		openUnfocused: open.openUnfocused,
		replaceBoxReference,
		search,
		searchBoxReference,
		searchInFolders: globs.searchInFolders,
		session,
		tree: model?.tree ?? null,
		treeReference,
	});
	const dismissLabel = withKey(
		intl.formatMessage(fileSearchMessages.dismiss),
		shortcutLabelForAction(FILE_SEARCH_ACTION_IDS.dismiss),
	);
	const dismissRow = useMemoizedFn((key: string) => {
		actions.runtime.execute(
			FILE_SEARCH_ACTION_IDS.dismiss,
			{ row: key },
			{ scope: actions.scope, source: 'button' },
		);
	});
	const rowLabels = useMemo(
		() => ({
			file: withKey(
				intl.formatMessage(fileSearchMessages.viewReplaceAll),
				shortcutLabelForAction(FILE_SEARCH_ACTION_IDS.replaceAllInFile),
			),
			folder: withKey(
				intl.formatMessage(fileSearchMessages.viewReplaceAll),
				shortcutLabelForAction(FILE_SEARCH_ACTION_IDS.replaceAllInFolder),
			),
			match: withKey(
				intl.formatMessage(fileSearchMessages.viewReplace),
				shortcutLabelForAction(FILE_SEARCH_ACTION_IDS.replace),
			),
		}),
		[intl, shortcutLabelForAction],
	);
	const { active: replaceActive, replacement, replaceRow } = replacing;
	const renderRow = useMemo(
		() =>
			(row: VirtualTreeRow<string, SearchTreeItem>, rowState: VirtualTreeRowState): ReactNode => {
				const item = row.element;
				if (item.kind === 'input' || rules === null) return null;
				const { kind } = item;
				const { focused, hovered, selected } = rowState;
				return (
					<SearchResultRow
						actions={
							hovered || focused || selected
								? {
										dismiss: { label: dismissLabel, run: () => dismissRow(row.key) },
										replace: replaceActive
											? { label: rowLabels[kind], run: () => replaceRow(row.key, kind) }
											: null,
									}
								: null
						}
						gitDecorations={gitDecorations}
						item={item}
						replacement={replacement}
						root={root}
						rules={rules}
						showsCount={!hovered && !focused}
					/>
				);
			},
		[
			dismissLabel,
			dismissRow,
			gitDecorations,
			replaceActive,
			replaceRow,
			replacement,
			root,
			rowLabels,
			rules,
		],
	);
	const focusSearchBox = useMemoizedFn(() => {
		searchBoxReference.current?.focus({ preventScroll: true });
	});
	const change = useMemoizedFn((next: TextSearchInput, trigger: TextSearchTrigger) => {
		search?.update(next, trigger);
	});
	const changeReplace = useMemoizedFn((next: TextSearchReplaceBox) => {
		search?.setReplace(next);
	});
	const searchNow = useMemoizedFn(() => {
		search?.refresh();
	});
	const cancel = useMemoizedFn(() => {
		search?.cancel();
		focusSearchBox();
	});
	const toggleLayout = useMemoizedFn(() => {
		model?.showLayout(layout === 'tree' ? 'list' : 'tree');
	});
	const clear = useMemoizedFn(() => {
		search?.clear();
		focusSearchBox();
	});
	const searchAgain = useMemoizedFn(() => {
		search?.refresh();
		focusSearchBox();
	});
	const searchAgainInAllFiles = useMemoizedFn(() => {
		search?.update({ ...input, excludes: '', includes: '', only: null }, 'now');
		focusSearchBox();
	});
	const enableExcludes = useMemoizedFn(() => {
		setDetailsShown(true);
		search?.update({ ...input, useExcludeSettings: true }, 'now');
		focusSearchBox();
	});
	const searchInWorkspace = useMemoizedFn(() => {
		setDetailsShown(true);
		search?.update({ ...input, only: null }, 'now');
		focusSearchBox();
	});
	// Escape in a box stops the running search, as VS Code's does, and otherwise returns the keys.
	const onInputsEscape = useMemoizedFn(() => {
		if (search?.cancel() !== true) returnToTerminal();
	});
	// Escape in the results stops the running search and leaves the keys there, ahead of the tree's
	// own Escape, which clears the selection.
	const onTreeEscape = useMemoizedFn(() => search?.cancel() === true);
	// Once the tree has nothing left to clear, Escape reaches the view, which returns the keys to the
	// terminal, as the Explorer does; a control inside the view keeps its own Escape.
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		if (
			event.key !== 'Escape' ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			(event.target !== treeReference.current && event.target !== event.currentTarget)
		) {
			return;
		}
		event.preventDefault();
		returnToTerminal();
	});
	const pattern = state?.searched?.pattern ?? input.pattern;
	const treeLabel =
		state === null || state.phase === 'idle'
			? intl.formatMessage(fileSearchMessages.viewEmptySearch)
			: intl.formatMessage(fileSearchMessages.viewTreeLabel, {
					count: intl.formatMessage(fileSearchMessages.viewResultCount, {
						files: state.fileCount,
						results: state.resultCount,
					}),
					pattern,
				});
	return (
		<div
			className={styles['root']}
			data-slot='file-search'
			onKeyDown={onKeyDown}
			onKeyDownCapture={keys.onKeyDownCapture}
			ref={rootReference}
			tabIndex={-1}
		>
			<SearchHeader
				// VS Code offers Collapse All, disabled, until there are results to collapse.
				canCollapse={!hasResults || resultsTree.canCollapse}
				canClear={
					hasResults || input.pattern !== '' || input.includes !== '' || input.excludes !== ''
				}
				canRefresh={input.pattern !== ''}
				hasResults={hasResults}
				layout={layout}
				onCancel={cancel}
				onClear={clear}
				onCollapseAll={resultsTree.collapseAll}
				onExpandAll={resultsTree.expandAll}
				onLayoutToggle={toggleLayout}
				onOpenEditor={editors.openNew}
				onRefresh={searchNow}
				slow={state?.slow === true}
			/>
			<div className={styles['body']}>
				{state?.progress === true || state?.replacing === true ? (
					<ViewProgress label={intl.formatMessage(fileSearchMessages.viewProgress)} />
				) : null}
				<div className={styles['widgets']} onFocus={focus.onInputsFocus}>
					<SearchInputs
						changes={changes}
						detailsShown={detailsShown}
						error={state === null ? null : searchErrorText(intl, state)}
						excludesBoxReference={excludesBoxReference}
						histories={model?.histories}
						includesBoxReference={includesBoxReference}
						input={input}
						keyLabels={{
							...keys.labels,
							replaceAll: shortcutLabelForAction(FILE_SEARCH_ACTION_IDS.replaceAll),
						}}
						onChange={change}
						onDetailsToggle={() => setDetailsShown(!detailsShown)}
						onEscape={onInputsEscape}
						onReplaceAll={replacing.replaceAll}
						onReplaceChange={changeReplace}
						onSubmit={searchNow}
						replace={replace}
						replaceAllEnabled={replacing.replaceAllEnabled}
						replaceBoxReference={replaceBoxReference}
						replaces={search?.replaces === true}
						searchBoxReference={searchBoxReference}
					/>
				</div>
				{/* What was found shows only once the files are known to be where they were. */}
				{state === null || session === null ? null : (
					<SearchMessages
						onEnableExcludes={enableExcludes}
						onOpenInEditor={editors.openResults}
						onSearchAgain={searchAgain}
						onSearchAgainInAllFiles={searchAgainInAllFiles}
						onSearchInWorkspace={searchInWorkspace}
						openInEditorKey={shortcutLabelForAction(SEARCH_EDITOR_OPEN_ACTION_IDS.openResults)}
						state={state}
					/>
				)}
				<div className={styles['results']} onFocus={focus.onResultsFocus}>
					{resultsTree.model === null || session === null ? null : (
						<VirtualTreeMenu menu={menu}>
							<VirtualTree
								dragAndDrop={dragAndDrop}
								keyboardScope={treeKeyboardScope}
								label={treeLabel}
								model={resultsTree.model}
								onContextMenu={menu.onTreeContextMenu}
								onEscape={onTreeEscape}
								onOpen={open.onOpen}
								paddingBottom={ROW_HEIGHT}
								platform={platform}
								renderRow={renderRow}
								rowHeight={ROW_HEIGHT}
								selectionNavigation
								surface={surface}
								treeReference={treeReference}
							/>
						</VirtualTreeMenu>
					)}
				</div>
			</div>
		</div>
	);
}
