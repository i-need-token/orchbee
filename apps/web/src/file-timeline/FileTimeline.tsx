import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ViewProgress } from '@orchbee/ui/components';
import * as React from 'react';

import type { FileOverlayOpenFile } from '../file-overlay';
import type { FileWorkspaceSession } from '../file-session';
import {
	ViewSectionHeader,
	type ViewSectionDisclosure,
	type ViewSectionViews,
} from '../view-section';
import type { VirtualTreeSurface } from '../virtual-tree';
import { TimelineTools } from './components/timeline-tools/TimelineTools';
import { TimelineTree } from './components/timeline-tree/TimelineTree';
import { useTimelineCommands, type TimelineReportActionOutcome } from './hooks/useTimelineCommands';
import { useTimelineFocus } from './hooks/useTimelineFocus';
import { useTimelineModel } from './hooks/useTimelineModel';
import { useTimelineSources } from './hooks/useTimelineSources';
import type { LocalHistoryCommands } from './local-history/LocalHistoryCommands';
import type { TimelineFilterStorage } from './model/timeline-filter-storage';
import type { TimelineMemory } from './model/TimelineMemory';
import type { FileTimelineFocus } from './types/file-timeline-focus';
import type { TimelineFollowing, TimelineSource } from './types/timeline';
import { timelineMessageText } from './utils/timelineMessageText';
import { timelineTargetName } from './utils/timelineTargetName';
import styles from './FileTimeline.module.css';

interface FileTimelineProps {
	readonly actionRuntime: ActionRuntime;
	/** The scope the section's own Actions nest in while it is there. */
	readonly actionScope: ActionScope;
	/** What collapses the section to its header and expands it again. */
	readonly disclosure: ViewSectionDisclosure;
	/** What the overlay's active tab is of, whose timeline shows unless one is pinned. */
	readonly following: TimelineFollowing;
	/** Whether the Workspace holds a Git repository, which an empty timeline says when it does not. */
	readonly hasRepositories: boolean;
	/** The window's commands on local history entries. */
	readonly localHistory: LocalHistoryCommands;
	/** What the timeline of the session's files keeps while no view shows it; null without a session. */
	readonly memory: TimelineMemory | null;
	/** Opens a file or a change in the file overlay, where the items open. */
	readonly openFile: FileOverlayOpenFile;
	/** Which platform's keys the list answers to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Receives what moves the keys into the section and what opens a timeline in it. */
	readonly ref?: React.Ref<FileTimelineFocus> | undefined;
	/** Runs a command chosen in the section and says its refusal or failure. */
	readonly reportActionOutcome: TimelineReportActionOutcome;
	/**
	 * Gives the keys back to the current terminal, or to what covers it, as Escape does once the list
	 * has nothing to clear.
	 */
	readonly returnToTerminal: () => void;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** Whether the view around the section shows. */
	readonly shown: boolean;
	/** The session's sources besides its local history. */
	readonly sources: readonly TimelineSource[];
	/** Where the filter is saved between runs; without it it is not. */
	readonly storage?: TimelineFilterStorage | undefined;
	/** The surface the list stands on. */
	readonly surface: VirtualTreeSurface;
	/** The views that the header's menu shows and hides. */
	readonly views: ViewSectionViews;
}

/**
 * VS Code's Timeline below the Explorer: what happened to the file of the overlay's active tab, newest
 * first, from local history and the sources given, which a click opens as a change. It can be pinned
 * to the timeline it shows, filtered by source, and loads page by page as it scrolls.
 */
export function FileTimeline({
	actionRuntime,
	actionScope,
	disclosure,
	following,
	hasRepositories,
	localHistory,
	memory,
	openFile,
	platform,
	ref,
	reportActionOutcome,
	returnToTerminal,
	session,
	shown,
	sources: others,
	storage,
	surface,
	views,
}: FileTimelineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = React.useRef<HTMLElement>(null);
	const treeReference = React.useRef<HTMLDivElement>(null);
	const { collapsed } = disclosure;
	const sources = useTimelineSources(session, localHistory, others);
	const { model, state, toggleSource } = useTimelineModel({
		following,
		memory,
		shown: shown && !collapsed,
		sources,
		storage,
	});
	const scope = React.useMemo(
		() => actionRuntime.createScope('file-timeline', actionScope),
		[actionRuntime, actionScope],
	);
	const commands = useTimelineCommands({
		localHistory,
		model,
		report: reportActionOutcome,
		runtime: actionRuntime,
		scope,
		session,
		toggleSource,
	});
	useTimelineFocus(ref, rootReference, treeReference, model);
	const open = useMemoizedFn((input: Parameters<FileOverlayOpenFile>[0]) => {
		// The list turned a click or a key into the open, so the section runs the Action itself.
		openFile(input, { scope, source: 'programmatic' });
	});
	// VS Code's Escape clears the list's selection and focus first, and the list takes the key while it
	// does; then the key gives the keys back to the terminal.
	const onKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLElement>) => {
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
	const title = intl.formatMessage(fileTimelineMessages.title);
	const target = state?.target ?? null;
	const targetName = target === null ? undefined : timelineTargetName(intl, target);
	const description =
		targetName !== undefined && state?.pinned === true
			? intl.formatMessage(fileTimelineMessages.pinned, { name: targetName })
			: targetName;
	const message = state?.message ?? null;
	return (
		// VS Code writes the relative times anew as the focus arrives.
		<section
			className={styles['root']}
			data-slot='file-timeline'
			data-view-section=''
			onFocus={({ currentTarget, relatedTarget }) => {
				if (!(relatedTarget instanceof Node) || !currentTarget.contains(relatedTarget)) {
					model?.refreshSoon();
				}
			}}
			onKeyDown={onKeyDown}
			ref={rootReference}
			tabIndex={-1}
		>
			<ViewSectionHeader
				description={description}
				disclosure={disclosure}
				label={intl.formatMessage(fileTimelineMessages.section, { name: title })}
				title={title}
				tooltip={target?.kind === 'file' ? target.resource.path : undefined}
				views={views}
			>
				{state === null ? null : <TimelineTools commands={commands} state={state} />}
			</ViewSectionHeader>
			{collapsed || model === null || state === null || session === null ? null : (
				<div className={styles['body']}>
					{state.loading ? <ViewProgress label={title} late={message === null} /> : null}
					<TimelineTree
						commands={commands}
						model={model}
						openFile={open}
						platform={platform}
						state={state}
						surface={surface}
						treeReference={treeReference}
						workspaceId={session.workspaceId}
					/>
					{message === null ? null : (
						<p className={styles['message']} role='status'>
							{timelineMessageText(intl, message, target, hasRepositories)}
						</p>
					)}
				</div>
			)}
		</section>
	);
}
