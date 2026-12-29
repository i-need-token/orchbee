import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, type ReactNode, type RefObject } from 'react';

import type { GitGraphModel, GitGraphState } from '../../model/GitGraphModel';
import { columnChoices } from '../../utils/columnChoices';
import { GitGraphTool } from '../git-graph-tool/GitGraphTool';
import { GitGraphRepositories } from './components/git-graph-repositories/GitGraphRepositories';
import { GitGraphScope } from './components/git-graph-scope/GitGraphScope';
import { GitGraphSearch } from './components/git-graph-search/GitGraphSearch';
import { GitGraphSync } from './components/git-graph-sync/GitGraphSync';
import { GitGraphViewMenu } from './components/git-graph-view-menu/GitGraphViewMenu';
import styles from './GitGraphBar.module.css';

interface GitGraphBarProps {
	readonly branchesShown: boolean;
	readonly model: GitGraphModel;
	readonly onFetch: () => void;
	readonly onPull: () => void;
	readonly onPush: () => void;
	/** Gives the keys back to the list. */
	readonly onLeaveSearch: () => void;
	/** Has the graph's tab show another repository. */
	readonly onShowRepository: (repository: string) => void;
	readonly onToggleBranches: () => void;
	readonly searchField: RefObject<HTMLInputElement | null>;
	/** Whether Git serves the repository, or is about to as far as anyone can tell. */
	readonly served: boolean;
	readonly state: GitGraphState;
	readonly width: number;
}

/**
 * The widths from which the buttons have their names, from which the repository's button has its
 * name, from which Refresh stands on the bar, and from which the search has a place of its own. A
 * narrower bar gives them up in that order.
 */
const NAMES_FROM = 860;
const REPOSITORY_FROM = 720;
const REFRESH_FROM = 640;
const SEARCH_FROM = 560;

/**
 * Which repository shows where the files show several, what shows of it, the search through it, the
 * way to and from the remote, and reading it all again.
 */
export function GitGraphBar({
	branchesShown,
	model,
	onFetch,
	onLeaveSearch,
	onPull,
	onPush,
	onShowRepository,
	onToggleBranches,
	searchField,
	served,
	state: {
		columns,
		columnsShown,
		find,
		history,
		live,
		options,
		reading,
		repositories,
		root,
		rules,
		summary,
	},
	width,
}: GitGraphBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** Whether the search was opened on a bar too narrow to have it there all the time. */
	const [opened, setOpened] = useState(false);
	const narrow = width < SEARCH_FROM;
	const searching = !narrow || opened || find !== null;
	const { main = [] } = history?.references ?? {};
	const { repository } = model;
	/** The switcher stands only where there is another repository to show. */
	const others = repositories.some((each) => each.repository !== repository);
	const refresh = (): void => model.refresh();
	/** Refresh is in one place at a time: on the bar, or in the view's menu on a bar short of room. */
	const refreshOnBar = width >= REFRESH_FROM;
	const search = searching ? (
		<GitGraphSearch
			field={searchField}
			find={find}
			live={live}
			model={model}
			onLeave={() => {
				setOpened(false);
				onLeaveSearch();
			}}
		/>
	) : null;
	return (
		<div
			aria-label={intl.formatMessage(gitGraphMessages.bar)}
			className={styles['root']}
			role='toolbar'
		>
			<GitGraphTool
				icon={branchesShown ? 'sidebar-left' : 'sidebar-left-off'}
				label={intl.formatMessage(gitGraphMessages.branchesShow)}
				pressed={branchesShown}
				onClick={onToggleBranches}
			/>
			{narrow && searching ? (
				search
			) : (
				<>
					{others ? (
						<GitGraphRepositories
							named={width >= REPOSITORY_FROM}
							repositories={repositories}
							repository={repository}
							root={root}
							rules={rules}
							onShow={onShowRepository}
						/>
					) : null}
					{history === null || history.graph.commits.count === 0 ? null : (
						<GitGraphScope
							references={history.references}
							scope={options.scope}
							onChange={(scope) => model.setOptions({ scope })}
						/>
					)}
					{search ?? (
						<span className={styles['last']}>
							<GitGraphTool
								icon='search'
								label={intl.formatMessage(gitGraphMessages.search)}
								onClick={() => {
									setOpened(true);
									requestAnimationFrame(() => searchField.current?.focus());
								}}
							/>
						</span>
					)}
					<GitGraphSync
						live={served}
						remotes={history?.graph.remotes.length ?? 0}
						summary={summary}
						wide={width >= NAMES_FROM}
						onFetch={onFetch}
						onPull={onPull}
						onPush={onPush}
					/>
					{refreshOnBar ? (
						<GitGraphTool
							icon='refresh'
							label={intl.formatMessage(gitGraphMessages.refresh)}
							turning={reading}
							onClick={refresh}
						/>
					) : null}
					<GitGraphViewMenu
						columns={columnChoices(intl, columns, columnsShown)}
						main={main[0]?.local ?? null}
						options={options}
						onChange={(change) => model.setOptions(change)}
						onColumns={(change) => model.setColumns(change)}
						onRefresh={refreshOnBar ? null : refresh}
					/>
				</>
			)}
		</div>
	);
}
