import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useEffect, useMemo, useSyncExternalStore, type ReactNode, type RefObject } from 'react';

import { filePathKey } from '../../../file-session';
import { graphFileSearch } from '../../model/graph-find';
import type { GitGraphModel, GitGraphState } from '../../model/GitGraphModel';
import type { GraphArrangement } from '../../model/graph-panes';
import type { GraphChange } from '../../model/GraphChangeReads';
import type { GraphSubject } from '../../model/graphSubject';
import type { ShownHistory } from '../../model/shown-history';
import type { GitGraphHost, GraphPlaces, GraphTabOpening } from '../../types/git-graph-host';
import type { GraphMenuGroup, GraphMenuTarget } from '../../types/graph-menu';
import {
	graphChangesTab,
	graphChangeTab,
	graphStashTab,
	graphVersionTab,
} from '../../utils/graph-openings';
import { graphFileMenu, graphFolderMenu } from '../../utils/graph-file-menus';
import { GitGraphMenuButton } from '../git-graph-menu-button/GitGraphMenuButton';
import { GitGraphTool } from '../git-graph-tool/GitGraphTool';
import { GitGraphChanges } from './components/git-graph-changes/GitGraphChanges';
import { GitGraphChosenCommits } from './components/git-graph-chosen-commits/GitGraphChosenCommits';
import { GitGraphCommitFacts } from './components/git-graph-commit-facts/GitGraphCommitFacts';
import { GitGraphComparisonFacts } from './components/git-graph-comparison-facts/GitGraphComparisonFacts';
import { GitGraphDetailsBody } from './components/git-graph-details-body/GitGraphDetailsBody';
import { GitGraphHash } from './components/git-graph-hash/GitGraphHash';
import { GitGraphParentChoice } from './components/git-graph-parent-choice/GitGraphParentChoice';
import { GitGraphStashFacts } from './components/git-graph-stash-facts/GitGraphStashFacts';
import { GitGraphWorktreeFacts } from './components/git-graph-worktree-facts/GitGraphWorktreeFacts';
import styles from './GitGraphDetails.module.css';
import { useGraphDetails } from './hooks/useGraphDetails';

interface GitGraphDetailsProps {
	/** Holds the list of files, which takes the keys. */
	readonly files: RefObject<HTMLDivElement | null>;
	/** Whether the details could stand beside the graph as well as below it. */
	readonly fits: boolean;
	readonly history: ShownHistory;
	readonly host: GitGraphHost;
	readonly menuOf: (target: GraphMenuTarget) => readonly GraphMenuGroup[];
	readonly messagePlace: GraphArrangement['messagePlace'];
	readonly model: GitGraphModel;
	/** Gives the keys back to the graph. */
	readonly onLeave: () => void;
	readonly place: GraphArrangement['detailsPlace'];
	readonly places: GraphPlaces;
	readonly state: GitGraphState;
	readonly subject: GraphSubject;
}

/** A file opened from a menu shows for a look, with the keys. */
const FROM_MENU: GraphTabOpening = { focus: true, preview: true };

/** What the menu of the details is about; null where nothing can be done with it. */
function targetOf(subject: GraphSubject): GraphMenuTarget | null {
	switch (subject.kind) {
		case 'commit':
		case 'commits':
		case 'uncommitted':
			return subject;
		case 'comparison':
			return null;
		case 'stash':
			return { commit: subject.stash.commit, kind: 'stash' };
		case 'worktree':
			return { kind: 'worktree', path: subject.worktree.path };
	}
}

/** Tells what the details are about from what they were about, though the history was read again. */
function nameOf(subject: GraphSubject): string {
	switch (subject.kind) {
		case 'commit':
			return subject.commit;
		case 'commits':
			return subject.commits.join(' ');
		case 'comparison':
			return `${subject.comparison.from}..${subject.comparison.to ?? ''}`;
		case 'stash':
			return subject.stash.commit;
		case 'uncommitted':
			return subject.kind;
		case 'worktree':
			return subject.worktree.path;
	}
}

/** The commits whose first lines the details show, besides the one in the list. */
function commitsNamed(subject: GraphSubject, parents: readonly string[]): readonly string[] {
	switch (subject.kind) {
		case 'commit':
			return [subject.commit, ...(parents.length > 1 ? parents : [])];
		case 'commits':
			return subject.commits;
		case 'comparison': {
			const { from, to } = subject.comparison;
			return to === null ? [from] : [from, to];
		}
		case 'stash':
		case 'uncommitted':
		case 'worktree':
			return [];
	}
}

/** Everything about what is chosen in the graph: what it says, and what it changed. */
export function GitGraphDetails({
	files,
	fits,
	history,
	host,
	menuOf,
	messagePlace,
	model,
	onLeave,
	place,
	places,
	state,
	subject,
}: GitGraphDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { repository, session, summaries } = model;
	const { panes, rules } = state;
	const { changes, comparing, details, error, parent, parents, setParent, tags, versions } =
		useGraphDetails(model, history, state, subject);
	useSyncExternalStore(summaries.subscribe, summaries.version);
	const summaryOf = useMemoizedFn((commit: string) => summaries.of(commit));
	const named = useMemo(() => commitsNamed(subject, parents), [parents, subject]);
	useEffect(() => {
		summaries.wantBesides(named);
	}, [named, summaries]);
	const filesPlace = useMemo(
		() => (rules === null ? null : { root: repository, rules }),
		[repository, rules],
	);

	const openChange = useMemoizedFn((change: GraphChange, opening: GraphTabOpening) => {
		if (rules === null) return;
		host.openChange(graphChangeTab(intl, change, { repository, rules }), opening);
	});
	const onPath = {
		onCopy: (text: string) => void host.copyText(text),
		onFind: (relative: string) => model.findOnly(graphFileSearch(relative)),
	};
	const menuOfFile = useMemoizedFn((change: GraphChange): readonly GraphMenuGroup[] => {
		if (rules === null) return [];
		const { path } = change.change;
		const version = graphVersionTab(intl, change, { repository, rules });
		return graphFileMenu(intl, {
			...onPath,
			change,
			onOpenChange: () => openChange(change, FROM_MENU),
			onOpenFile: () => host.openFile({ key: filePathKey(path, rules), path }, FROM_MENU),
			onOpenVersion: version === null ? null : () => host.openChange(version, FROM_MENU),
			place: { root: repository, rules },
		});
	});

	const menuOfFolder = useMemoizedFn((path: string): readonly GraphMenuGroup[] =>
		rules === null
			? []
			: graphFolderMenu(intl, { ...onPath, place: { root: repository, rules } }, path),
	);

	const commit = subject.kind === 'commit' ? subject.commit : null;
	const all =
		subject.kind === 'stash'
			? graphStashTab(intl, subject.stash, repository)
			: versions &&
				graphChangesTab(
					intl,
					versions,
					repository,
					commit === null ? null : (summaryOf(commit)?.subject ?? ''),
				);
	const target = targetOf(subject);
	const about = nameOf(subject);

	const title = (): ReactNode => {
		switch (subject.kind) {
			case 'commit':
				return <GitGraphHash commit={subject.commit} onCopy={(name) => host.copyText(name)} />;
			case 'commits':
				return intl.formatMessage(gitGraphMessages.severalChosen, {
					count: subject.commits.length,
				});
			case 'comparison':
				return intl.formatMessage(gitGraphMessages.comparing);
			case 'stash':
				return intl.formatMessage(gitGraphMessages.stash);
			case 'uncommitted':
				return intl.formatMessage(gitGraphMessages.uncommittedTitle);
			case 'worktree':
				return intl.formatMessage(gitGraphMessages.worktree);
		}
	};
	const facts = (): ReactNode => {
		switch (subject.kind) {
			case 'commit':
				return (
					<GitGraphCommitFacts
						askedTag={state.tag}
						commit={subject.commit}
						details={details}
						history={history}
						menuOf={menuOf}
						model={model}
						parents={parents}
						summary={summaryOf(subject.commit)}
						tags={tags}
						onOpenLink={host.openLink}
					/>
				);
			case 'commits':
				return <GitGraphChosenCommits commits={subject.commits} summaryOf={summaryOf} />;
			case 'comparison':
				return (
					<GitGraphComparisonFacts
						comparison={subject.comparison}
						history={history}
						model={model}
						summaryOf={summaryOf}
					/>
				);
			case 'stash':
				return <GitGraphStashFacts model={model} stash={subject.stash} />;
			case 'uncommitted':
				return (
					<Button
						className={styles['go']}
						size='xs'
						variant='secondary'
						onClick={() => host.notifications.showChanges(session.workspaceId)}
					>
						<ProductIcon name='source-control' />
						{intl.formatMessage(gitGraphMessages.openSourceControl)}
					</Button>
				);
			case 'worktree': {
				const { worktree } = subject;
				const { worktrees } = host;
				return (
					<GitGraphWorktreeFacts
						place={places.get(worktree.path)}
						worktree={worktree}
						onOpen={
							worktrees === null
								? null
								: () =>
										void worktrees.open({
											path: worktree.path,
											repository,
											workspaceId: session.workspaceId,
										})
						}
						onShowPlace={({ workspaceId }) => host.showWorkspace(workspaceId)}
					/>
				);
			}
		}
	};
	return (
		<section aria-label={intl.formatMessage(gitGraphMessages.details)} className={styles['root']}>
			<div className={styles['head']}>
				<div className={styles['title']}>{title()}</div>
				{subject.kind === 'comparison' && subject.comparison.to !== null ? (
					<GitGraphTool
						icon='arrow-swap'
						label={intl.formatMessage(gitGraphMessages.compareSwap)}
						onClick={() => {
							const { from, to } = subject.comparison;
							if (to !== null) model.compare(to, from);
						}}
					/>
				) : null}
				{target === null ? null : (
					<GitGraphMenuButton
						menu={() => menuOf(target)}
						trigger={
							<Button size='xs' variant='secondary'>
								{intl.formatMessage(gitGraphMessages.detailsActions)}
								<ProductIcon name='chevron-down' />
							</Button>
						}
					/>
				)}
				{fits ? (
					<GitGraphTool
						icon={place === 'beside' ? 'split-down' : 'sidebar-right'}
						label={intl.formatMessage(
							place === 'beside' ? gitGraphMessages.detailsBelow : gitGraphMessages.detailsBeside,
						)}
						onClick={() =>
							model.setPanes({ detailsPlace: place === 'beside' ? 'below' : 'beside' })
						}
					/>
				) : null}
				<GitGraphTool
					icon='close'
					label={intl.formatMessage(gitGraphMessages.detailsClose)}
					onClick={() => {
						model.clearSelection();
						onLeave();
					}}
				/>
			</div>
			<GitGraphDetailsBody
				about={about}
				facts={facts()}
				files={
					comparing ? (
						<GitGraphChanges
							against={
								parent !== null && parents.length > 1 ? (
									<GitGraphParentChoice
										chosen={parent}
										parents={parents}
										summaryOf={summaryOf}
										onChoose={setParent}
									/>
								) : null
							}
							changes={changes}
							error={error}
							// Another list starts at its top, with its folders open, also where it was read before.
							key={about}
							list={files}
							live={state.live}
							menuOf={menuOfFile}
							menuOfFolder={menuOfFolder}
							place={filesPlace}
							platform={host.platform}
							view={panes.files}
							onLeave={onLeave}
							onOpen={openChange}
							onOpenAll={
								all === null ? null : () => host.openChange(all, { focus: true, preview: false })
							}
							onRetry={() => model.changes.retry()}
							onView={(view) => model.setPanes({ files: view })}
						/>
					) : null
				}
				model={model}
				panes={panes}
				place={messagePlace}
				settled={subject.kind !== 'commit' || details !== null || error !== null}
				worded={subject.kind === 'commit' || subject.kind === 'stash'}
			/>
		</section>
	);
}
