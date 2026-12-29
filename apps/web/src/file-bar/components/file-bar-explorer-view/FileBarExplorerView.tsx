import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileBarMessages,
	fileExplorerMessages,
	fileTimelineMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import * as React from 'react';

import {
	FileExplorer,
	type FileExplorerFocus,
	type FileExplorerProps,
} from '../../../file-explorer';
import type { FileOverlayGitDecorations, FileOverlayOpenFile } from '../../../file-overlay';
import type { FileResource } from '../../../file-session';
import { FileTimeline, type FileTimelineFocus } from '../../../file-timeline';
import { GIT_GRAPH_ACTION_IDS } from '../../../git-graph-actions';
import {
	OpenEditors,
	openEditorsHeights,
	useOpenEditorsCount,
	useOpenEditorsList,
	type OpenEditorsFocus,
} from '../../../open-editors';
import { useScmTimeline } from '../../../source-control';
import { ViewSectionSash, type ViewSectionToggle } from '../../../view-section';
import type { FileBarColumnProps } from '../../file-bar-contract';
import type { ExplorerSectionsState } from '../../file-bar-explorer-sections-storage';
import type { FileBarPlace } from '../../FileBarPlaces';
import { useAfterRender } from './hooks/useAfterRender';
import { useExplorerSections } from './hooks/useExplorerSections';
import { useSectionResize } from './hooks/useSectionResize';
import type { FileBarExplorerFocus } from './types/file-bar-explorer-focus';
import styles from './FileBarExplorerView.module.css';

interface FileBarExplorerViewProps extends Pick<
	FileBarColumnProps,
	| 'actionRuntime'
	| 'actionScope'
	| 'activeFile'
	| 'downloads'
	| 'explorerRequest'
	| 'fileEditors'
	| 'fileOperations'
	| 'findInFolders'
	| 'localFileHost'
	| 'localHistory'
	| 'notifications'
	| 'openEditors'
	| 'openEditorsRequest'
	| 'openExternal'
	| 'openFile'
	| 'platform'
	| 'reportActionOutcome'
	| 'returnToTerminal'
	| 'settings'
	| 'shortcutLabelForAction'
	| 'storage'
	| 'surface'
	| 'terminals'
	| 'timelineFollowing'
> {
	/** Git's decorations of the session's files, which the open editors show; null without a session. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	/** What the view shows of the files; null while there are none to show. */
	readonly place: FileBarPlace | null;
	/** Receives what moves the keys into the view, and its sections. */
	readonly ref?: React.Ref<FileBarExplorerFocus> | undefined;
	/** Whether the column shows this view. */
	readonly shown: boolean;
}

/** VS Code's views of its Explorer, by the names the menus and the layout know them. */
type ExplorerSectionId = 'folders' | 'open-editors' | 'timeline';

function pixels(size: number | null): string | undefined {
	return size === null ? undefined : `${size}px`;
}

/**
 * VS Code's Explorer view container: the overlay's tabs once they are asked for, the Workspace's files
 * and, on a machine that keeps local history, the timeline below them. Each collapses to its header
 * while another shows, and a sash divides the room between two expanded. The tabs and the timeline can
 * be hidden from the menus of the headers and the toggles row.
 */
export function FileBarExplorerView({
	actionRuntime,
	actionScope,
	activeFile,
	downloads,
	explorerRequest,
	fileEditors,
	fileOperations,
	findInFolders,
	gitDecorations,
	localFileHost,
	localHistory,
	notifications,
	openEditors,
	openEditorsRequest,
	openExternal,
	openFile,
	place,
	platform,
	ref,
	reportActionOutcome,
	returnToTerminal,
	settings,
	shortcutLabelForAction,
	shown,
	storage,
	surface,
	terminals,
	timelineFollowing,
}: FileBarExplorerViewProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const session = place?.session ?? null;
	const rootReference = React.useRef<HTMLDivElement>(null);
	const openEditorsReference = React.useRef<OpenEditorsFocus>(null);
	const explorerReference = React.useRef<FileExplorerFocus>(null);
	const timelineReference = React.useRef<FileTimelineFocus>(null);
	const lastFocused = React.useRef<ExplorerSectionId | null>(null);
	const afterRender = useAfterRender();
	const { change, sections } = useExplorerSections(storage);
	const hasTimeline = session !== null && session.capabilities.has('files-history');
	const timelineShown = hasTimeline && sections.timelineVisible;
	const openEditorsShown = sections.openEditorsVisible;
	const git = useScmTimeline({
		actionRuntime,
		actionScope,
		openExternal,
		session: timelineShown ? session : null,
	});
	// VS Code merges the header of a container's only view, which never collapses, into the container's.
	const only = !openEditorsShown && !timelineShown;
	const foldersCollapsed = !only && sections.foldersCollapsed;
	const openEditorsCollapsed = !openEditorsShown || sections.openEditorsCollapsed;
	const timelineCollapsed = !timelineShown || sections.timelineCollapsed;
	// VS Code's Reveal in Explorer View, New File and New Folder expand the files first.
	React.useEffect(() => {
		if (foldersCollapsed && explorerRequest !== null && explorerRequest.pending() !== null) {
			change({ foldersCollapsed: false });
		}
	}, [change, explorerRequest, foldersCollapsed]);
	// VS Code's Focus on Open Editors View shows them, expanded, first.
	React.useEffect(() => {
		if (openEditorsCollapsed && openEditorsRequest?.pending() === true) {
			change({ openEditorsCollapsed: false, openEditorsVisible: true });
		}
	}, [change, openEditorsCollapsed, openEditorsRequest]);
	// VS Code's container gives the keys to the expanded files, which it expands where every view is
	// collapsed, and otherwise to the view that had them last.
	const focus = useMemoizedFn(() => {
		if (!foldersCollapsed || (openEditorsCollapsed && timelineCollapsed)) {
			if (foldersCollapsed) {
				change({ foldersCollapsed: false });
				afterRender(() => explorerReference.current?.focus());
			} else {
				explorerReference.current?.focus();
			}
			return;
		}
		const toTimeline =
			openEditorsCollapsed || (!timelineCollapsed && lastFocused.current === 'timeline');
		(toTimeline ? timelineReference : openEditorsReference).current?.focus();
	});
	const show = (
		change_: Partial<Pick<ExplorerSectionsState, 'openEditorsVisible' | 'timelineVisible'>>,
	): void => {
		const root = rootReference.current;
		const holdsKeys = (): boolean => root?.contains(root.ownerDocument.activeElement) === true;
		const held = holdsKeys();
		change(change_);
		if (!held) return;
		// A view that goes hands on the keys it had.
		afterRender(() => {
			if (!holdsKeys()) focus();
		});
	};
	const toggles: readonly ViewSectionToggle[] = [
		{
			checked: openEditorsShown,
			disabled: false,
			id: 'open-editors',
			label: intl.formatMessage(fileBarMessages.openEditors),
			run: () => show({ openEditorsVisible: !openEditorsShown }),
		},
		{
			checked: true,
			disabled: true,
			id: 'folders',
			label: intl.formatMessage(fileExplorerMessages.folders),
			run: () => undefined,
		},
		...(hasTimeline
			? [
					{
						checked: timelineShown,
						disabled: false,
						id: 'timeline',
						label: intl.formatMessage(fileTimelineMessages.title),
						run: () => show({ timelineVisible: !timelineShown }),
					},
				]
			: []),
	];
	const readToggles = useMemoizedFn(() => toggles);
	React.useImperativeHandle(ref, () => ({ focus, sections: readToggles }), [focus, readToggles]);
	const viewsOf = (id: ExplorerSectionId) => ({ id, toggles });
	const openTimeline = useMemoizedFn(
		({ directory, resource }: Parameters<NonNullable<FileExplorerProps['openTimeline']>>[0]) => {
			if (timelineCollapsed) change({ timelineCollapsed: false, timelineVisible: true });
			afterRender(() => {
				timelineReference.current?.open({ directory, kind: 'file', resource });
				timelineReference.current?.focus();
			});
		},
	);
	const openGitGraph = useMemoizedFn(({ path }: FileResource) => {
		if (session === null) return;
		const { terminal, workspaceId } = session;
		reportActionOutcome('menu', () =>
			actionRuntime.execute(
				GIT_GRAPH_ACTION_IDS.open,
				{ path, terminal, workspaceId },
				{ scope: actionScope, source: 'menu' },
			),
		);
	});
	const openEditorsList = useOpenEditorsList(openEditors);
	const openEditorsSizes = openEditorsHeights(useOpenEditorsCount(openEditorsList));
	const openPressedFile = useMemoizedFn((...request: Parameters<FileOverlayOpenFile>) =>
		openEditorsList === null
			? openFile(...request)
			: openEditorsList.delayRows(() => openFile(...request)),
	);
	const openEditorsResize = useSectionResize(sections.openEditorsSize, false, (openEditorsSize) =>
		change({ openEditorsSize }),
	);
	const timelineResize = useSectionResize(sections.timelineSize, true, (timelineSize) =>
		change({ timelineSize }),
	);
	const divided = !foldersCollapsed && !timelineCollapsed;
	const othersExpanded = !foldersCollapsed || !timelineCollapsed;
	const dividedAs = openEditorsCollapsed ? 'in-two' : 'in-three';
	return (
		<div
			className={styles['root']}
			data-divided={divided ? dividedAs : undefined}
			ref={rootReference}
		>
			{openEditorsShown ? (
				<div
					className={styles['section']}
					data-collapsed={openEditorsCollapsed ? '' : undefined}
					data-section='open-editors'
					ref={openEditorsResize.reference}
					style={{
						// Alone expanded, it takes the room its list asks for.
						'--ob-comp-file-bar-open-editors-block-size': othersExpanded
							? pixels(openEditorsResize.height)
							: '100%',
						'--ob-comp-file-bar-open-editors-max-block-size': pixels(openEditorsSizes.maximum),
						'--ob-comp-file-bar-open-editors-min-block-size': pixels(openEditorsSizes.minimum),
					}}
					onFocus={() => {
						lastFocused.current = 'open-editors';
					}}
				>
					<OpenEditors
						disclosure={{
							collapsed: openEditorsCollapsed,
							onToggle: () => change({ openEditorsCollapsed: !openEditorsCollapsed }),
						}}
						gitDecorations={gitDecorations}
						host={openEditors}
						list={openEditorsList}
						platform={platform}
						ref={openEditorsReference}
						request={openEditorsRequest}
						returnToTerminal={returnToTerminal}
						shown={shown}
						surface={surface}
						views={viewsOf('open-editors')}
					/>
				</div>
			) : null}
			{!openEditorsCollapsed &&
			othersExpanded &&
			openEditorsSizes.minimum < openEditorsSizes.maximum ? (
				<ViewSectionSash
					onDrag={openEditorsResize.onDrag}
					onDragEnd={openEditorsResize.onDragEnd}
					onDragStart={openEditorsResize.onDragStart}
				/>
			) : null}
			<div
				className={styles['section']}
				data-collapsed={foldersCollapsed ? '' : undefined}
				data-fill=''
				data-section='folders'
			>
				<FileExplorer
					actionRuntime={actionRuntime}
					actionScope={actionScope}
					activeFile={activeFile}
					disclosure={
						only
							? null
							: {
									collapsed: foldersCollapsed,
									onToggle: () => change({ foldersCollapsed: !foldersCollapsed }),
								}
					}
					downloads={downloads}
					fileEditors={fileEditors}
					fileOperations={fileOperations}
					findInFolders={findInFolders}
					localFileHost={localFileHost}
					notifications={notifications}
					openFile={openFile}
					openGitGraph={session?.capabilities.has('files-graph') === true ? openGitGraph : null}
					openPressedFile={openPressedFile}
					openTimeline={hasTimeline ? openTimeline : null}
					place={place?.explorer ?? null}
					platform={platform}
					ref={explorerReference}
					reportActionOutcome={reportActionOutcome}
					request={explorerRequest}
					returnToTerminal={returnToTerminal}
					settings={settings}
					shortcutLabelForAction={shortcutLabelForAction}
					surface={surface}
					terminals={terminals}
					views={viewsOf('folders')}
				/>
			</div>
			{divided ? (
				<ViewSectionSash
					onDrag={timelineResize.onDrag}
					onDragEnd={timelineResize.onDragEnd}
					onDragStart={timelineResize.onDragStart}
				/>
			) : null}
			{timelineShown ? (
				<div
					className={styles['section']}
					data-collapsed={timelineCollapsed ? '' : undefined}
					data-fill={foldersCollapsed ? '' : undefined}
					data-section='timeline'
					ref={timelineResize.reference}
					style={{ '--ob-comp-file-bar-timeline-block-size': pixels(timelineResize.height) }}
					onFocus={() => {
						lastFocused.current = 'timeline';
					}}
				>
					<FileTimeline
						actionRuntime={actionRuntime}
						actionScope={git.scope}
						disclosure={{
							collapsed: timelineCollapsed,
							onToggle: () => change({ timelineCollapsed: !timelineCollapsed }),
						}}
						following={timelineFollowing}
						hasRepositories={git.hasRepositories}
						localHistory={localHistory}
						memory={place?.timeline ?? null}
						openFile={openFile}
						platform={platform}
						ref={timelineReference}
						reportActionOutcome={reportActionOutcome}
						returnToTerminal={returnToTerminal}
						session={session}
						shown={shown}
						sources={git.sources}
						storage={storage}
						surface={surface}
						views={viewsOf('timeline')}
					/>
				</div>
			) : null}
		</div>
	);
}
