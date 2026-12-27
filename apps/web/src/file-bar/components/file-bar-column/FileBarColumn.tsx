import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

import { prefetchCodeEditor } from '../../../code-editor';
import { explorerOverlayDecorations } from '../../../file-explorer';
import { SearchView, type SearchViewFocus } from '../../../file-search';
import {
	ScmClosedRepositories,
	SourceControl,
	useSourceControlCount,
	type SourceControlFocus,
} from '../../../source-control';
import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../workbench-keyboard-scopes';
import type { FileBarColumnProps } from '../../file-bar-contract';
import type { FileBarViewId } from '../../file-bar-layout';
import { FileBarExplorerView } from '../file-bar-explorer-view/FileBarExplorerView';
import type { FileBarExplorerFocus } from '../file-bar-explorer-view/types/file-bar-explorer-focus';
import { FileBarAreaMenu } from './components/file-bar-area-menu/FileBarAreaMenu';
import { FileBarRowMenu } from './components/file-bar-row-menu/FileBarRowMenu';
import { FileBarViewSwitcher } from './components/file-bar-view-switcher/FileBarViewSwitcher';
import { useFileBarRowMenu } from './hooks/useFileBarRowMenu';
import { useFileBarViewFocusRequest } from './hooks/useFileBarViewFocusRequest';
import styles from './FileBarColumn.module.css';

/** Focus anywhere in the column reaches the File Bar's keys and its `Mod+K` sequences. */
const FILE_BAR_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'file-bar' };

/**
 * The toggles row, where the view toggles sit and whose menu holds them and the File Bar's place,
 * above the active view. Docked, the row lies on the window's ground and the view stands on a sheet
 * below it, as what an Area of Tabs shows stands below its Tab row; over the layout or filling the
 * window, both lie on the one surface the File Bar brings. At the window's top the row stands level
 * with the Tab rows, as their equal; only where a desktop window's caption buttons cover its end
 * does a band above it hold them. A view mounts the first time it shows and stays while the column
 * does, as VS Code keeps a view it has created, so switching back finds it as it was.
 */
export function FileBarColumn({
	actionRuntime,
	actionScope,
	activeFile,
	activeSide,
	activeView,
	areaMenu,
	downloads,
	explorerRequest,
	fileEditors,
	fileOperations,
	findInFolders,
	gitSessions,
	holdsKeys,
	localFileHost,
	localHistory,
	notifications,
	onRowPointerDown,
	onSelectView,
	openEditors,
	openEditorsRequest,
	openExternal,
	openFile,
	platform,
	questions,
	quickInput,
	reportActionOutcome,
	returnToTerminal,
	revealInExplorer,
	rowMenu,
	searchEditors,
	searchFind,
	searchViews,
	session,
	settings,
	shortcutLabelForAction,
	storage,
	surface,
	terminals,
	textFiles,
	timelineFollowing,
	toggles,
	topRow,
	unsavedFiles,
	viewFocusRequest,
	worktrees,
}: FileBarColumnProps): ReactNode {
	const rootReference = useRef<HTMLDivElement>(null);
	const rowReference = useRef<HTMLDivElement>(null);
	const explorerReference = useRef<FileBarExplorerFocus>(null);
	// VS Code's menu of a container's title starts with its views.
	const buildRowMenu = useMemoizedFn(() => {
		const explorer = activeView === 'explorer' ? explorerReference.current : null;
		return rowMenu(
			(explorer?.sections() ?? []).map((section) => ({ ...section, kind: 'section' })),
		);
	});
	const menu = useFileBarRowMenu(rowReference, buildRowMenu);
	useWorkbenchKeyboardScope(rootReference, FILE_BAR_KEYBOARD_SCOPE);
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	// The editor loads at idle once the column shows, so the first file opened does not wait for it.
	useEffect(() => prefetchCodeEditor(locale), [locale]);
	const idPrefix = useId();
	const tabIdOf = useMemo(
		() =>
			(view: FileBarViewId): string =>
				`${idPrefix}-tab-${view}`,
		[idPrefix],
	);
	const viewId = `${idPrefix}-view`;
	const [explorerMounted, setExplorerMounted] = useState(activeView === 'explorer');
	if (activeView === 'explorer' && !explorerMounted) setExplorerMounted(true);
	const [searchMounted, setSearchMounted] = useState(activeView === 'search');
	if (activeView === 'search' && !searchMounted) setSearchMounted(true);
	const [sourceControlMounted, setSourceControlMounted] = useState(activeView === 'source-control');
	if (activeView === 'source-control' && !sourceControlMounted) setSourceControlMounted(true);
	const searchReference = useRef<SearchViewFocus>(null);
	const sourceControlReference = useRef<SourceControlFocus>(null);
	const focusView = useMemoizedFn((): boolean => {
		const references: Readonly<
			Record<FileBarViewId, { readonly current: { focus(): void } | null }>
		> = {
			explorer: explorerReference,
			search: searchReference,
			'source-control': sourceControlReference,
		};
		const view = references[activeView].current;
		view?.focus();
		return view !== null;
	});
	// The repositories closed in each Workspace, which Source Control and its toggle's count leave out.
	const closedRepositories = useMemo(() => new ScmClosedRepositories(storage), [storage]);
	const changes = useSourceControlCount(session, closedRepositories);
	// The open editors and the Search view's results show the Explorer's Git decorations.
	const gitDecorations = useMemo(
		() => (session === null ? null : explorerOverlayDecorations(session, intl)),
		[intl, session],
	);
	const viewReference = useFileBarViewFocusRequest(viewFocusRequest, focusView);
	const trailingPlaces = topRow?.trailingPlaces ?? false;
	return (
		<div className={styles['root']} data-surface={surface} ref={rootReference}>
			{/* Only where a desktop window's caption buttons stand at the top end does the column keep a
			    band above its row for them; its stylesheet shows the band there and nowhere else. */}
			{trailingPlaces ? (
				<div className={styles['topRow']} data-slot='file-bar-top-row'>
					{topRow?.leadingPlace ?? null}
					<span className={styles['fileBarTogglePlace']} data-file-bar-toggle-place='' />
					<span
						className={styles['windowControlsPlace']}
						data-slot='file-bar-window-controls-place'
					/>
				</div>
			) : null}
			<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
				<ContextMenuTrigger
					className={styles['togglesRow']}
					data-slot='file-bar-toggles-row'
					data-title-bar={topRow === null ? undefined : ''}
					data-trailing-places={trailingPlaces || undefined}
					onPointerDown={onRowPointerDown ?? undefined}
					ref={rowReference}
				>
					{topRow?.leadingPlace ?? null}
					<FileBarViewSwitcher
						activeView={activeView}
						changes={changes}
						holdsKeys={holdsKeys}
						onSelectView={onSelectView}
						tabIdOf={tabIdOf}
						toggles={toggles}
						viewId={viewId}
					/>
					<FileBarAreaMenu entries={areaMenu} rowReference={rowReference} />
					{trailingPlaces ? (
						<span className={styles['rowFileBarTogglePlace']} data-file-bar-toggle-place='' />
					) : null}
				</ContextMenuTrigger>
				<FileBarRowMenu
					entries={menu.entries}
					finalFocus={menu.finalFocus}
					onChoose={menu.choose}
				/>
			</ContextMenu>
			<div
				aria-labelledby={tabIdOf(activeView)}
				className={styles['view']}
				data-slot='file-bar-view'
				data-view={activeView}
				id={viewId}
				ref={viewReference}
				role='tabpanel'
				tabIndex={-1}
			>
				{explorerMounted ? (
					<div className={styles['viewContent']} hidden={activeView !== 'explorer'}>
						<FileBarExplorerView
							actionRuntime={actionRuntime}
							actionScope={actionScope}
							activeFile={activeFile}
							downloads={downloads}
							explorerRequest={explorerRequest}
							fileEditors={fileEditors}
							fileOperations={fileOperations}
							findInFolders={findInFolders}
							gitDecorations={gitDecorations}
							localFileHost={localFileHost}
							localHistory={localHistory}
							notifications={notifications}
							openEditors={openEditors}
							openEditorsRequest={openEditorsRequest}
							openExternal={openExternal}
							openFile={openFile}
							platform={platform}
							ref={explorerReference}
							reportActionOutcome={reportActionOutcome}
							returnToTerminal={returnToTerminal}
							session={session}
							settings={settings}
							shortcutLabelForAction={shortcutLabelForAction}
							shown={activeView === 'explorer'}
							storage={storage}
							surface={surface}
							terminals={terminals}
							timelineFollowing={timelineFollowing}
						/>
					</div>
				) : null}
				{searchMounted ? (
					<div className={styles['viewContent']} hidden={activeView !== 'search'}>
						<SearchView
							actionRuntime={actionRuntime}
							actionScope={actionScope}
							activeFile={activeFile}
							changes={changes !== null && changes > 0}
							editors={searchEditors}
							find={searchFind}
							gitDecorations={gitDecorations}
							notifications={notifications}
							openFile={openFile}
							platform={platform}
							questions={questions}
							ref={searchReference}
							reportActionOutcome={reportActionOutcome}
							returnToTerminal={returnToTerminal}
							revealInExplorer={revealInExplorer}
							session={session}
							shortcutLabelForAction={shortcutLabelForAction}
							shown={activeView === 'search'}
							surface={surface}
							terminals={terminals}
							views={searchViews}
						/>
					</div>
				) : null}
				{sourceControlMounted ? (
					<div className={styles['viewContent']} hidden={activeView !== 'source-control'}>
						<SourceControl
							actionRuntime={actionRuntime}
							actionScope={actionScope}
							activeSide={activeSide}
							closed={closedRepositories}
							gitSessions={gitSessions}
							localFileHost={localFileHost}
							notifications={notifications}
							openExternal={openExternal}
							platform={platform}
							questions={questions}
							quickInput={quickInput}
							ref={sourceControlReference}
							revealInExplorer={revealInExplorer}
							session={session}
							settings={settings}
							shown={activeView === 'source-control'}
							storage={storage}
							surface={surface}
							terminals={terminals}
							textFiles={textFiles}
							unsavedFiles={unsavedFiles}
							worktrees={worktrees}
						/>
					</div>
				) : null}
			</div>
		</div>
	);
}
