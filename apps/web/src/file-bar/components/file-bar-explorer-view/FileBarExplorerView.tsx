import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';
import { flushSync } from 'react-dom';

import {
	FileExplorer,
	type FileExplorerFocus,
	type FileExplorerProps,
} from '../../../file-explorer';
import { FileTimeline, type FileTimelineFocus } from '../../../file-timeline';
import { useScmTimeline } from '../../../source-control';
import { ViewSectionSash } from '../../../view-section';
import type { FileBarColumnProps } from '../../file-bar-contract';
import { useExplorerSections } from './hooks/useExplorerSections';
import styles from './FileBarExplorerView.module.css';

interface FileBarExplorerViewProps extends Pick<
	FileBarColumnProps,
	| 'actionRuntime'
	| 'actionScope'
	| 'activeFile'
	| 'explorerRequest'
	| 'fileEditors'
	| 'fileOperations'
	| 'findInFolders'
	| 'localFileHost'
	| 'localHistory'
	| 'notifications'
	| 'openExternal'
	| 'openFile'
	| 'platform'
	| 'reportActionOutcome'
	| 'returnToTerminal'
	| 'session'
	| 'settings'
	| 'shortcutLabelForAction'
	| 'storage'
	| 'terminals'
	| 'timelineFollowing'
> {
	/** Receives what moves the keys into the view. */
	readonly ref?: React.Ref<FileExplorerFocus> | undefined;
	/** Whether the column shows this view. */
	readonly shown: boolean;
}

/**
 * VS Code's Explorer view container: the Workspace's files and, on a machine that keeps local
 * history, the timeline below them. Each collapses to its header, and a sash divides the room between
 * the two expanded.
 */
export function FileBarExplorerView({
	actionRuntime,
	actionScope,
	activeFile,
	explorerRequest,
	fileEditors,
	fileOperations,
	findInFolders,
	localFileHost,
	localHistory,
	notifications,
	openExternal,
	openFile,
	platform,
	ref,
	reportActionOutcome,
	returnToTerminal,
	session,
	settings,
	shortcutLabelForAction,
	shown,
	storage,
	terminals,
	timelineFollowing,
}: FileBarExplorerViewProps): React.ReactNode {
	const timelineElement = React.useRef<HTMLDivElement>(null);
	const explorerReference = React.useRef<FileExplorerFocus>(null);
	const timelineReference = React.useRef<FileTimelineFocus>(null);
	const dragOrigin = React.useRef(0);
	const [dragging, setDragging] = React.useState<number | null>(null);
	const { change, sections } = useExplorerSections(storage);
	const hasTimeline = session !== null && session.capabilities.has('files-history');
	const git = useScmTimeline({
		actionRuntime,
		actionScope,
		openExternal,
		session: hasTimeline ? session : null,
	});
	const foldersCollapsed = hasTimeline && sections.foldersCollapsed;
	const timelineCollapsed = !hasTimeline || sections.timelineCollapsed;
	// VS Code's Reveal in Explorer View, New File and New Folder expand the files first.
	React.useEffect(() => {
		if (foldersCollapsed && explorerRequest !== null && explorerRequest.pending() !== null) {
			change({ foldersCollapsed: false });
		}
	}, [change, explorerRequest, foldersCollapsed]);
	// VS Code's container gives the keys to its first expanded view, and expands the files where each
	// is collapsed.
	React.useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				if (foldersCollapsed && !timelineCollapsed) {
					timelineReference.current?.focus();
					return;
				}
				if (foldersCollapsed) flushSync(() => change({ foldersCollapsed: false }));
				explorerReference.current?.focus();
			},
		}),
		[change, foldersCollapsed, timelineCollapsed],
	);
	const openTimeline = useMemoizedFn(
		({ directory, resource }: Parameters<NonNullable<FileExplorerProps['openTimeline']>>[0]) => {
			if (timelineCollapsed) flushSync(() => change({ timelineCollapsed: false }));
			timelineReference.current?.open({ directory, kind: 'file', resource });
			timelineReference.current?.focus();
		},
	);
	const divided = !foldersCollapsed && !timelineCollapsed;
	const timelineSize = dragging ?? sections.timelineSize;
	return (
		<div className={styles['root']} data-divided={divided ? '' : undefined}>
			<div
				className={styles['section']}
				data-collapsed={foldersCollapsed ? '' : undefined}
				data-fill=''
			>
				<FileExplorer
					actionRuntime={actionRuntime}
					actionScope={actionScope}
					activeFile={activeFile}
					disclosure={
						hasTimeline
							? {
									collapsed: foldersCollapsed,
									onToggle: () => change({ foldersCollapsed: !foldersCollapsed }),
								}
							: null
					}
					fileEditors={fileEditors}
					fileOperations={fileOperations}
					findInFolders={findInFolders}
					localFileHost={localFileHost}
					notifications={notifications}
					openFile={openFile}
					openTimeline={hasTimeline ? openTimeline : null}
					platform={platform}
					ref={explorerReference}
					reportActionOutcome={reportActionOutcome}
					request={explorerRequest}
					returnToTerminal={returnToTerminal}
					session={session}
					settings={settings}
					shortcutLabelForAction={shortcutLabelForAction}
					storage={storage}
					terminals={terminals}
				/>
			</div>
			{divided ? (
				<ViewSectionSash
					onDrag={(offset) => setDragging(Math.max(0, dragOrigin.current - offset))}
					onDragEnd={() => {
						// The height the room gave it, which is what the next drag starts from.
						const height = timelineElement.current?.offsetHeight;
						if (dragging !== null && height !== undefined) change({ timelineSize: height });
						setDragging(null);
					}}
					onDragStart={() => {
						dragOrigin.current = timelineElement.current?.offsetHeight ?? 0;
					}}
				/>
			) : null}
			{hasTimeline ? (
				<div
					className={styles['section']}
					data-collapsed={timelineCollapsed ? '' : undefined}
					data-fill={foldersCollapsed ? '' : undefined}
					ref={timelineElement}
					style={{
						'--ob-comp-file-bar-timeline-block-size':
							timelineSize === null ? undefined : `${timelineSize}px`,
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
						openFile={openFile}
						platform={platform}
						ref={timelineReference}
						reportActionOutcome={reportActionOutcome}
						returnToTerminal={returnToTerminal}
						session={session}
						shown={shown}
						sources={git.sources}
						storage={storage}
					/>
				</div>
			) : null}
		</div>
	);
}
