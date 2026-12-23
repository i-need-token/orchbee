import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ViewProgress } from '@orchbee/ui/components';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import { useWorkbenchKeyboardScope } from '../workbench-keyboard-scopes';
import { GitGraphBanner } from './components/git-graph-banner/GitGraphBanner';
import { GitGraphBar } from './components/git-graph-bar/GitGraphBar';
import { GitGraphBranches } from './components/git-graph-branches/GitGraphBranches';
import { GitGraphDetails } from './components/git-graph-details/GitGraphDetails';
import { GitGraphDialog } from './components/git-graph-dialog/GitGraphDialog';
import { GitGraphLimits } from './components/git-graph-limits/GitGraphLimits';
import { GitGraphSplit } from './components/git-graph-split/GitGraphSplit';
import { GitGraphStanding } from './components/git-graph-standing/GitGraphStanding';
import { GitGraphTable } from './components/git-graph-table/GitGraphTable';
import { GitGraphUnread } from './components/git-graph-unread/GitGraphUnread';
import styles from './GitGraph.module.css';
import { useGraphClock } from './hooks/useGraphClock';
import { useMeasuredWidth } from './hooks/useMeasuredWidth';
import { useWorktreeRefresh } from './hooks/useWorktreeRefresh';
import {
	arrangeGraph,
	DEFAULT_GRAPH_PANES,
	LEAST_BRANCHES_WIDTH,
	LEAST_DETAILS_HEIGHT,
	LEAST_DETAILS_WIDTH,
	LEAST_GRAPH_HEIGHT,
	LEAST_GRAPH_WIDTH,
} from './model/graph-panes';
import { graphSubject } from './model/graphSubject';
import type { OpenGitGraph } from './OpenGitGraph';
import type { GraphMenuGroup, GraphMenuTarget } from './types/graph-menu';
import { GRAPH_KEY_CHORDS } from './utils/graph-key-chords';
import { folderName } from './utils/worktree-text';

export interface GitGraphProps {
	/** Whether no session shows the repository any more. */
	readonly gone: boolean;
	readonly graph: OpenGitGraph;
	/** Offers how the graph takes the keys its tab is given, and null once it cannot. */
	readonly onFocus: (take: (() => void) | null) => void;
}

/** A repository's whole history as a graph, and what can be done from it. */
export function GitGraph({ gone, graph, onFocus }: GitGraphProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { commands, host, model } = graph;
	const { repository } = model;
	const state = useSyncExternalStore(model.subscribe, model.state);
	const places = useSyncExternalStore(host.subscribePlaces, host.places);
	const activity = useSyncExternalStore(commands.activity.subscribe, commands.activity.state);
	const operation = useSyncExternalStore(commands.operation.subscribe, commands.operation.state);
	const root = useRef<HTMLDivElement>(null);
	const table = useRef<HTMLDivElement>(null);
	const files = useRef<HTMLDivElement>(null);
	const searchField = useRef<HTMLInputElement>(null);
	const width = useMeasuredWidth(root);
	const { away, compared, error, find, history, live, options, panes, reading, selection } = state;
	const now = useGraphClock(history);
	const { branchesFit, branchesShown, detailsFit, detailsPlace } = arrangeGraph(width, panes);
	/** Whether the branches are open over a graph too narrow for them beside it. */
	const [branchesOver, setBranchesOver] = useState(false);
	const subject = useMemo(
		() => (history === null ? null : graphSubject(history, selection, compared)),
		[compared, history, selection],
	);
	const menuOf = useMemoizedFn((target: GraphMenuTarget): readonly GraphMenuGroup[] =>
		commands.menu(target),
	);
	const onSwitch = useMemoizedFn((reference: string) => commands.switchTo(reference));

	const toList = useMemoizedFn(() =>
		(table.current ?? root.current)?.focus({ preventScroll: true }),
	);
	useEffect(() => {
		onFocus(toList);
		return () => onFocus(null);
	}, [onFocus, toList]);
	// The list takes the keys its tab was given before there was one.
	const read = history !== null;
	useLayoutEffect(() => {
		if (read && document.activeElement === root.current) toList();
	}, [read, toList]);
	useWorktreeRefresh(host, model);
	useWorkbenchKeyboardScope(root, {
		actionScope: host.actionScope,
		kind: 'widget',
		widget: 'git-graph',
		yields: GRAPH_KEY_CHORDS,
	});
	const onKeyDown = (event: KeyboardEvent): void => {
		const command = host.platform === 'apple' ? event.metaKey : event.ctrlKey;
		if (!command || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'f') return;
		event.preventDefault();
		searchField.current?.focus();
		searchField.current?.select();
	};

	const branches =
		history === null ? null : (
			<GitGraphBranches
				history={history}
				menuOf={menuOf}
				model={model}
				now={now}
				options={options}
				places={places}
				platform={host.platform}
				onShowPlace={({ workspaceId }) => host.showWorkspace(workspaceId)}
				onSwitch={onSwitch}
			/>
		);
	const details =
		history === null || subject === null ? null : (
			<GitGraphDetails
				files={files}
				fits={detailsFit}
				history={history}
				host={host}
				menuOf={menuOf}
				model={model}
				place={detailsPlace}
				places={places}
				state={state}
				subject={subject}
				onLeave={toList}
			/>
		);
	const retry = (): void => {
		// The button goes once the history was read.
		toList();
		model.refresh();
	};
	return (
		<section
			aria-label={intl.formatMessage(gitGraphMessages.titleOf, {
				repository: folderName(repository),
			})}
			className={styles['root']}
			ref={root}
			tabIndex={-1}
			onKeyDown={onKeyDown}
		>
			<GitGraphBar
				branchesShown={branchesFit ? branchesShown : branchesOver}
				model={model}
				searchField={searchField}
				state={state}
				width={width}
				onFetch={() => commands.fetch()}
				onLeaveSearch={toList}
				onPull={() => commands.pull()}
				onPush={() => commands.push()}
				onToggleBranches={() => {
					if (branchesFit) model.setPanes({ branches: !branchesShown });
					else setBranchesOver((open) => !open);
				}}
			/>
			{read ? (
				<GitGraphStanding
					away={away}
					error={error}
					gone={gone}
					repository={repository}
					onLeave={toList}
					onRetry={retry}
				/>
			) : null}
			{operation === null ? null : (
				<GitGraphBanner commands={commands} operation={operation} onLeave={toList} />
			)}
			<GitGraphLimits
				find={find}
				main={history?.references.main[0]?.local ?? null}
				model={model}
				options={options}
			/>
			<div className={styles['body']}>
				{activity === null && !reading && !(live && find?.busy === true) ? null : (
					<div className={styles['progress']} data-asked={activity === null ? undefined : ''}>
						<ViewProgress
							label={
								activity ??
								intl.formatMessage(reading ? gitGraphMessages.updating : gitGraphMessages.findBusy)
							}
						/>
					</div>
				)}
				{history === null ? (
					<GitGraphUnread
						away={away}
						failure={error === null ? null : { detail: error.detail ?? '', onRetry: retry }}
						gone={gone}
						repository={repository}
						onLeave={toList}
					/>
				) : (
					<GitGraphSplit
						after={
							details === null || detailsPlace === 'below'
								? null
								: {
										content: details,
										id: 'details',
										least: LEAST_DETAILS_WIDTH,
										onSized: (detailsWidth) => model.setPanes({ detailsWidth }),
										size: panes.detailsWidth,
										usual: DEFAULT_GRAPH_PANES.detailsWidth,
									}
						}
						before={
							branchesShown
								? {
										content: branches,
										id: 'branches',
										least: LEAST_BRANCHES_WIDTH,
										onSized: (branchesWidth) => model.setPanes({ branchesWidth }),
										size: panes.branchesWidth,
										usual: DEFAULT_GRAPH_PANES.branchesWidth,
									}
								: null
						}
						id='graph'
						least={LEAST_GRAPH_WIDTH}
						orientation='horizontal'
					>
						<GitGraphSplit
							after={
								details === null || detailsPlace === 'beside'
									? null
									: {
											content: details,
											id: 'details',
											least: LEAST_DETAILS_HEIGHT,
											onSized: (detailsHeight) => model.setPanes({ detailsHeight }),
											size: panes.detailsHeight,
											usual: DEFAULT_GRAPH_PANES.detailsHeight,
										}
							}
							before={null}
							id='list'
							least={LEAST_GRAPH_HEIGHT}
							orientation='vertical'
						>
							<GitGraphTable
								history={history}
								menuOf={menuOf}
								model={model}
								now={now}
								reference={table}
								state={state}
								onOpen={() => files.current?.focus({ preventScroll: true })}
								onShowChanges={() => host.notifications.showChanges(model.session.workspaceId)}
								onSwitch={onSwitch}
							/>
						</GitGraphSplit>
					</GitGraphSplit>
				)}
				{branchesOver && !branchesFit ? <div className={styles['over']}>{branches}</div> : null}
			</div>
			<GitGraphDialog commands={commands} />
		</section>
	);
}
