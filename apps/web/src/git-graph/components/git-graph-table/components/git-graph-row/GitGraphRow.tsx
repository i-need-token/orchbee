import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { memo, type ReactNode } from 'react';

import type { GitCommitSummary } from '../../../../../file-session';
import type { GraphColor } from '../../../../graph/graph-colors';
import { graphWidth } from '../../../../graph/graph-drawing';
import { formatGraphTime } from '../../../../utils/graph-time';
import type { LaidLabels } from '../../../../utils/label-lines';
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
	/**
	 * What on it takes the drag above it: `commit`, or a label or a remote's name in one, by the full
	 * name of its branch or tag.
	 */
	readonly drop: string | null;
	/** Whether it is the commit checked out. */
	readonly head: boolean;
	readonly id: string;
	/** Its branches and tags, which decide how many lines it takes. */
	readonly labels: LaidLabels;
	/** How many columns the graph's lines take beside it. */
	readonly lines: number;
	/** Whether its menu is open. */
	readonly menuOpen: boolean;
	/** The time dates are told from. */
	readonly now: number;
	/** Whether others are of more interest: it is a merge, or not what a search looks for. */
	readonly quiet: boolean;
	readonly row: number;
	/** Where it starts in the list, in pixels. */
	readonly start: number;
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
	head,
	id,
	labels,
	lines,
	menuOpen,
	now,
	quiet,
	row,
	start,
}: GitGraphRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const menuLabel = intl.formatMessage(gitGraphMessages.rowMenu);
	const summary = content.kind === 'commit' ? content.summary : null;
	const time = content.kind === 'stash' ? content.timeMs : summary?.authorTimeMs;
	const { end, lines: labelLines } = labels;
	const message =
		summary === undefined ? (
			<span className={styles['pending']} />
		) : (
			<span className={styles['subject']}>{titleOf(intl, content)}</span>
		);
	return (
		<div
			aria-rowindex={row + 1}
			aria-selected={chosen}
			className={styles['root']}
			data-active={active ? '' : undefined}
			data-drop-target={drop === null ? undefined : ''}
			data-head={head ? '' : undefined}
			data-menu-open={menuOpen ? '' : undefined}
			data-quiet={quiet ? '' : undefined}
			data-row={row}
			id={id}
			role='row'
			style={{
				'--ob-comp-git-graph-lines-size': `${graphWidth(lines)}px`,
				'--ob-comp-git-graph-start': `${start}px`,
			}}
		>
			<div className={styles['message']} role='gridcell'>
				{labelLines.map((line, at) => (
					<div className={styles['line']} key={at}>
						{line.map(({ cut, label }) => (
							<GitGraphLabel
								color={color}
								cut={cut}
								drop={drop}
								key={label.reference.name}
								label={label}
							/>
						))}
						{end?.line === at ? <GitGraphMoreLabels leftOut={end.leftOut} /> : null}
						{at === labelLines.length - 1 ? message : null}
					</div>
				))}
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
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-label={menuLabel}
							className={styles['menu']}
							data-row-menu=''
							tabIndex={-1}
							type='button'
						/>
					}
				>
					<ProductIcon name='ellipsis' />
				</TooltipTrigger>
				<TooltipContent>{menuLabel}</TooltipContent>
			</Tooltip>
		</div>
	);
});
