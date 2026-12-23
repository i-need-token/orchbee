import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { memo, type ReactNode } from 'react';

import type { GitCommitSummary } from '../../../../../file-session';
import type { GraphColor } from '../../../../graph/graph-colors';
import { GRAPH_ROW, graphWidth } from '../../../../graph/graph-drawing';
import type { GraphLabel } from '../../../../model/graphReferences';
import { formatGraphTime } from '../../../../utils/graph-time';
import { labelsThatFit } from '../../../../utils/labelsThatFit';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import { GitGraphLabel } from '../git-graph-label/GitGraphLabel';
import { GitGraphMoreLabels } from '../git-graph-more-labels/GitGraphMoreLabels';
import styles from './GitGraphRow.module.css';

/** The columns beside the message that have room. */
export interface GraphColumnsShown {
	readonly author: boolean;
	readonly commit: boolean;
	readonly date: boolean;
}

/** What a row shows, whatever it stands for. */
export type GraphRowContent =
	| {
			readonly kind: 'commit';
			readonly commit: string;
			/** Whether it brought in commits that are not shown. */
			readonly folded: boolean;
			readonly labels: readonly GraphLabel[];
			readonly merge: boolean;
			/** What it says; undefined until it was read, null when it could not be. */
			readonly summary: GitCommitSummary | null | undefined;
	  }
	| { readonly kind: 'stash'; readonly message: string; readonly timeMs: number }
	| { readonly count: number; readonly kind: 'uncommitted' }
	/** What is uncommitted in another working tree, by the branch or folder people know it by. */
	| { readonly count: number; readonly kind: 'worktree'; readonly name: string };

interface GitGraphRowProps {
	readonly active: boolean;
	readonly chosen: boolean;
	readonly color: GraphColor;
	readonly columns: GraphColumnsShown;
	readonly content: GraphRowContent;
	/** What on it takes the drag above it: `commit`, or a label by the full name of its branch or tag. */
	readonly drop: string | null;
	readonly id: string;
	/** How many columns the graph's lines take beside it. */
	readonly lines: number;
	/** Whether its menu is open. */
	readonly menuOpen: boolean;
	/** The time dates are told from. */
	readonly now: number;
	/** Whether others are of more interest: it is a merge, or not what a search looks for. */
	readonly quiet: boolean;
	/** The width of its lines and its message, in pixels. */
	readonly room: number;
	readonly row: number;
}

function titleOf(intl: IntlShape, content: GraphRowContent): string {
	switch (content.kind) {
		case 'commit':
			return content.summary?.subject ?? content.commit;
		case 'stash':
			return content.message;
		case 'uncommitted':
			return intl.formatMessage(gitGraphMessages.uncommitted, { count: content.count });
		case 'worktree':
			return intl.formatMessage(gitGraphMessages.uncommittedIn, {
				count: content.count,
				name: content.name,
			});
	}
}

/** One row of the history. */
export const GitGraphRow = memo(function GitGraphRow({
	active,
	chosen,
	color,
	columns,
	content,
	drop,
	id,
	lines,
	menuOpen,
	now,
	quiet,
	room,
	row,
}: GitGraphRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const summary = content.kind === 'commit' ? content.summary : null;
	const time = content.kind === 'stash' ? content.timeMs : summary?.authorTimeMs;
	const labels = content.kind === 'commit' ? content.labels : [];
	const title = titleOf(intl, content);
	const fit = labelsThatFit(labels, title, room - graphWidth(lines));
	return (
		<div
			aria-rowindex={row + 1}
			aria-selected={chosen}
			className={styles['root']}
			data-active={active ? '' : undefined}
			data-drop-target={drop === null ? undefined : ''}
			data-menu-open={menuOpen ? '' : undefined}
			data-quiet={quiet ? '' : undefined}
			data-row={row}
			id={id}
			role='row'
			style={{
				'--ob-comp-git-graph-lines-size': `${graphWidth(lines)}px`,
				'--ob-comp-git-graph-start': `${row * GRAPH_ROW}px`,
			}}
		>
			<div className={styles['message']} role='gridcell'>
				{labels.slice(0, fit).map((label) => (
					<GitGraphLabel
						color={color}
						dropTarget={drop === label.reference.name}
						key={label.reference.name}
						label={label}
					/>
				))}
				{labels.length > fit ? <GitGraphMoreLabels labels={labels.slice(fit)} /> : null}
				{summary === undefined ? (
					<span className={styles['pending']} />
				) : (
					<span className={styles['subject']}>{title}</span>
				)}
			</div>
			{columns.author ? (
				<div className={styles['meta']} role='gridcell'>
					{summary?.authorName}
				</div>
			) : null}
			{columns.date ? (
				<div className={styles['date']} role='gridcell'>
					{time === undefined ? null : formatGraphTime(intl, time, now)}
				</div>
			) : null}
			{columns.commit ? (
				<div className={styles['commit']} role='gridcell'>
					{content.kind === 'commit' ? content.commit.slice(0, SHORT_COMMIT) : null}
				</div>
			) : null}
			<button
				aria-label={intl.formatMessage(gitGraphMessages.rowMenu)}
				className={styles['menu']}
				data-row-menu=''
				tabIndex={-1}
				type='button'
			>
				<ProductIcon name='ellipsis' />
			</button>
		</div>
	);
});
