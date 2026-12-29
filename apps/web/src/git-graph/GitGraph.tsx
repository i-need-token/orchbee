import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ViewProgress } from '@orchbee/ui/components';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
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
import { branchViewRows } from './utils/branchViewRows';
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
	const { branchesFit, branchesShown, detailsFit, detailsPlace, messagePlace } = arrangeGraph(
		width,
		panes,
	);
	const { over: branchesOver } = useSyncExternalStore(
		model.branches.subscribe,
		model.branches.state,
	);
	// A graph that shows again has yet to find its session, which nobody needs to see.
	const served = live || (away === null && error === null && !gone);
	const subject = useMemo(
		() => (history === null ? null : graphSubject(history, selection, compared)),
		[compared, history, selection],
	);
	const menuOf = useMemoizedFn((target: GraphMenuTarget): readonly GraphMenuGroup[] => {
		const reference =
			target.kind === 'reference' ? history?.references.byName.get(target.name) : undefined;
		// A branch's menu also holds what the graph shows of it, which is the view's to change.
		const view =
			reference === undefined
				? []
				: branchViewRows(intl, {
						onOptions: (change) => model.setOptions(change),
						options,
						reference,
					});
		return commands.menu(target, view);
	});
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
				messagePlace={messagePlace}
				model={model}
				place={detailsPlace}
				places={places}
				state={state}
				subject={subject}
				onLeave={toList}
			/>
		);
	// One split turns with the details, so that they stay as they are where a resize moves them.
	const beside = detailsPlace === 'beside';
	const detailsRoom = beside
		? {
				least: LEAST_DETAILS_WIDTH,
				onReset: () => model.setPanes({ detailsWidth: DEFAULT_GRAPH_PANES.detailsWidth }),
				onSized: (detailsWidth: number) => model.setPanes({ detailsWidth }),
				size: panes.detailsWidth,
			}
		: {
				least: LEAST_DETAILS_HEIGHT,
				onReset: () => model.setPanes({ detailsHeight: DEFAULT_GRAPH_PANES.detailsHeight }),
				onSized: (detailsHeight: number) => model.setPanes({ detailsHeight }),
				size: panes.detailsHeight,
			};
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
				served={served}
				searchField={searchField}
				state={state}
				width={width}
				onFetch={() => commands.fetch()}
				onLeaveSearch={toList}
				onPull={() => commands.pull()}
				onPush={() => commands.push()}
				onShowRepository={(other) => host.showRepository(other, model.session.terminal)}
				onToggleBranches={() => {
					if (branchesFit) model.setPanes({ branches: !branchesShown });
					else model.branches.change({ over: !branchesOver });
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
					<div className={styles['progress']}>
						<ViewProgress
							label={
								activity ??
								intl.formatMessage(reading ? gitGraphMessages.updating : gitGraphMessages.findBusy)
							}
							// What the person asked of Git shows at once; reading again needs no word at first.
							late={activity === null}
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
						after={null}
						before={
							branchesShown
								? {
										content: branches,
										id: 'branches',
										least: LEAST_BRANCHES_WIDTH,
										onReset: () =>
											model.setPanes({ branchesWidth: DEFAULT_GRAPH_PANES.branchesWidth }),
										onSized: (branchesWidth) => model.setPanes({ branchesWidth }),
										size: panes.branchesWidth,
									}
								: null
						}
						id='graph'
						least={LEAST_GRAPH_WIDTH}
						orientation='horizontal'
					>
						<GitGraphSplit
							after={
								details === null
									? null
									: { content: details, id: 'details', inset: true, ...detailsRoom }
							}
							before={null}
							id='list'
							least={beside ? LEAST_GRAPH_WIDTH : LEAST_GRAPH_HEIGHT}
							orientation={beside ? 'horizontal' : 'vertical'}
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
