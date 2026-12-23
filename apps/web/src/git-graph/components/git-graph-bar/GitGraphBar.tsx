import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, type ReactNode, type RefObject } from 'react';

import type { GitGraphModel, GitGraphState } from '../../model/GitGraphModel';
import { GitGraphTool } from '../git-graph-tool/GitGraphTool';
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
	readonly onToggleBranches: () => void;
	readonly searchField: RefObject<HTMLInputElement | null>;
	readonly state: GitGraphState;
	readonly width: number;
}

/** The widths from which the buttons have their names, and from which the search has a place of its own. */
const NAMES_FROM = 860;
const SEARCH_FROM = 560;

/** What shows, the search through it, and the way to and from the remote. */
export function GitGraphBar({
	branchesShown,
	model,
	onFetch,
	onLeaveSearch,
	onPull,
	onPush,
	onToggleBranches,
	searchField,
	state: { find, history, live, options, summary },
	width,
}: GitGraphBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** Whether the search was opened on a bar too narrow to have it there all the time. */
	const [opened, setOpened] = useState(false);
	const narrow = width < SEARCH_FROM;
	const searching = !narrow || opened || find !== null;
	const { main = [] } = history?.references ?? {};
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
						live={live}
						summary={summary}
						wide={width >= NAMES_FROM}
						onFetch={onFetch}
						onPull={onPull}
						onPush={onPush}
					/>
					<GitGraphViewMenu
						main={main[0]?.local ?? null}
						options={options}
						onChange={(change) => model.setOptions(change)}
						onRefresh={() => model.refresh()}
					/>
				</>
			)}
		</div>
	);
}
