import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress } from '@orchbee/ui/components';
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';

import type { FileOverlayOpenFile } from '../../file-overlay';
import type { FileWorkspaceSession } from '../../file-session';
import { VirtualTree, type VirtualTreeRow, type VirtualTreeRowState } from '../../virtual-tree';
import type { TextSearchInput } from '../model';
import type { FileSearchOpenText, TextSearchState, TextSearchTrigger } from '../text-search';
import { SearchHeader } from './components/search-header/SearchHeader';
import { SearchInputs } from './components/search-inputs/SearchInputs';
import { SearchMessages } from './components/search-messages/SearchMessages';
import { SearchResultRow } from './components/search-result-row/SearchResultRow';
import { useSearchFind } from './hooks/useSearchFind';
import { useSearchFocus } from './hooks/useSearchFocus';
import { useSearchOpen } from './hooks/useSearchOpen';
import { useSearchResultsTree } from './hooks/useSearchResultsTree';
import { useSearchViewKeys } from './hooks/useSearchViewKeys';
import { useTextSearch } from './hooks/useTextSearch';
import type { SearchTreeItem } from './types/search-tree-item';
import type { SearchViewFindRequest } from './types/search-view-find';
import type { SearchViewFocus } from './types/search-view-focus';
import styles from './SearchView.module.css';

/** VS Code's 22px result rows, which also leave one row of room below the last. */
const ROW_HEIGHT = 22;

export interface SearchViewProps {
	/** The scope the view runs the overlay's open Action in. */
	readonly actionScope: ActionScope;
	/** The latest Find in Files or Find in Folder ask, which the view takes once it can search. */
	readonly find: SearchViewFindRequest | null;
	/** Opens a match in the file overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The text a Workspace's open tabs hold, unsaved edits included, which each search reads first. */
	readonly openTexts: (workspaceId: string) => readonly FileSearchOpenText[];
	/** Which platform's keys the results answer to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Receives what moves focus into the view. */
	readonly ref?: Ref<SearchViewFocus> | undefined;
	/** Gives the keys back to the current terminal, as Escape does once the view has nothing to stop. */
	readonly returnToTerminal: () => void;
	/** The active Workspace's file session; null while there is none to search. */
	readonly session: FileWorkspaceSession | null;
	/** Whether the File Bar shows the view, which a search that follows the root waits for. */
	readonly shown: boolean;
}

/** VS Code's message under the search box: why its text could not be searched. */
function errorText(intl: IntlShape, state: TextSearchState | null): string | null {
	if (state === null) return null;
	if (state.invalidRegex !== null) {
		return intl.formatMessage(fileSearchMessages.viewRegexParseErrorDetail, {
			detail: state.invalidRegex,
		});
	}
	const { error } = state;
	if (error === null) return null;
	if (error.code === 'invalid-regex') {
		return error.detail === undefined || error.detail === ''
			? intl.formatMessage(fileSearchMessages.viewRegexParseError)
			: intl.formatMessage(fileSearchMessages.viewRegexParseErrorDetail, { detail: error.detail });
	}
	if (error.code === 'unavailable' && error.reason === 'search-binary') {
		return intl.formatMessage(fileSearchMessages.viewSearchUnavailable);
	}
	return intl.formatMessage(fileSearchMessages.viewSearchFailed);
}

/**
 * The File Bar's Search view, VS Code's without Replace: its title Actions, the search box with
 * Match Case, Match Whole Word and Use Regular Expression, files to include and exclude behind
 * Toggle Search Details, the messages that count the results or say why there are none, and the
 * results, which stream in as the search finds them, the open tabs' text first, and open a match in
 * the file overlay at its place. Escape stops a running search, and once nothing runs gives the keys
 * back to the current terminal. VS Code's keys move between the boxes and the results and toggle the
 * options and the details, and Find in Files and Find in Folder fill the boxes as they show the view.
 */
export function SearchView({
	actionScope,
	find,
	openFile,
	openTexts,
	platform,
	ref,
	returnToTerminal,
	session,
	shown,
}: SearchViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const searchBoxReference = useRef<HTMLInputElement>(null);
	const includesBoxReference = useRef<HTMLInputElement>(null);
	const excludesBoxReference = useRef<HTMLInputElement>(null);
	const treeReference = useRef<HTMLDivElement>(null);
	const [detailsShown, setDetailsShown] = useState(false);
	const { input, search, state } = useTextSearch({ openTexts, session, shown });
	const resultsTree = useSearchResultsTree(state);
	const rules = search?.rules ?? null;
	const root = state?.root ?? null;
	const hasResults = (state?.fileCount ?? 0) > 0;
	const focus = useSearchFocus(ref, searchBoxReference, treeReference, hasResults);
	const open = useSearchOpen(openFile, actionScope, session);
	const keys = useSearchViewKeys({
		detailsShown,
		excludesBoxReference,
		includesBoxReference,
		input,
		model: resultsTree.model,
		platform,
		search,
		searchBoxReference,
		setDetailsShown,
		treeReference,
	});
	const showDetails = useMemoizedFn(() => setDetailsShown(true));
	useSearchFind({ find, search, searchBoxReference, session, showDetails });
	const renderRow = useMemo(
		() =>
			(row: VirtualTreeRow<string, SearchTreeItem>, _rowState: VirtualTreeRowState): ReactNode => {
				const item = row.element;
				if (item.kind === 'input' || rules === null) return null;
				return <SearchResultRow item={item} root={root} rules={rules} />;
			},
		[root, rules],
	);
	const focusSearchBox = useMemoizedFn(() => {
		searchBoxReference.current?.focus({ preventScroll: true });
	});
	const change = useMemoizedFn((next: TextSearchInput, trigger: TextSearchTrigger) => {
		search?.update(next, trigger);
	});
	const searchNow = useMemoizedFn(() => {
		search?.refresh();
	});
	const cancel = useMemoizedFn(() => {
		search?.cancel();
		focusSearchBox();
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
		search?.update({ ...input, excludes: '', includes: '' }, 'now');
		focusSearchBox();
	});
	const enableExcludes = useMemoizedFn(() => {
		search?.update({ ...input, useExcludeSettings: true }, 'now');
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
				onCancel={cancel}
				onClear={clear}
				onCollapseAll={resultsTree.collapseAll}
				onExpandAll={resultsTree.expandAll}
				onRefresh={searchNow}
				slow={state?.slow === true}
			/>
			<div className={styles['body']}>
				{state?.progress === true ? (
					<ViewProgress label={intl.formatMessage(fileSearchMessages.viewProgress)} />
				) : null}
				<div className={styles['widgets']} onFocus={focus.onInputsFocus}>
					<SearchInputs
						detailsShown={detailsShown}
						error={errorText(intl, state)}
						excludesBoxReference={excludesBoxReference}
						includesBoxReference={includesBoxReference}
						input={input}
						keyLabels={keys.labels}
						onChange={change}
						onDetailsToggle={() => setDetailsShown((was) => !was)}
						onEscape={onInputsEscape}
						onSubmit={searchNow}
						searchBoxReference={searchBoxReference}
					/>
				</div>
				{state === null ? null : (
					<SearchMessages
						onEnableExcludes={enableExcludes}
						onSearchAgain={searchAgain}
						onSearchAgainInAllFiles={searchAgainInAllFiles}
						state={state}
					/>
				)}
				<div className={styles['results']} onFocus={focus.onResultsFocus}>
					{resultsTree.model === null ? null : (
						<VirtualTree
							label={treeLabel}
							model={resultsTree.model}
							onEscape={onTreeEscape}
							onOpen={open}
							paddingBottom={ROW_HEIGHT}
							platform={platform}
							renderRow={renderRow}
							rowHeight={ROW_HEIGHT}
							treeReference={treeReference}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
