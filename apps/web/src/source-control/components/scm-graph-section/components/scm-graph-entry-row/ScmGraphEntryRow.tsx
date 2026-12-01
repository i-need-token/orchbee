import { HoverCardTrigger, type HoverCardHandle } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	VirtualTreeLabel,
	VirtualTreeRowAction,
	type VirtualTreeRowState,
} from '../../../../../virtual-tree';
import { scmGraphLabels } from '../../../../graph/scm-graph-labels';
import { scmGraphHighlights } from '../../../../graph/scm-graph-row-text';
import type { ScmGraphEntry } from '../../../../graph/scm-graph-tree';
import { ScmGraphBadge } from '../scm-graph-badge/ScmGraphBadge';
import styles from './ScmGraphEntryRow.module.css';

/** VS Code's hover delay, in milliseconds. */
const HOVER_DELAY_MS = 300;

interface ScmGraphEntryRowProps {
	/** Who made a commit, or the branch a node's changes lead to. */
	readonly author: string;
	readonly entry: ScmGraphEntry;
	/** Whether the row holds the tree's focus, which shows its button as a hover does. */
	readonly focused: boolean;
	/** The characters of the row's text the find matched. */
	readonly highlights: VirtualTreeRowState['highlights'];
	/** The card that shows a commit's hover beside the row. */
	readonly hover: HoverCardHandle<ScmGraphEntry>;
	/** The entry's lanes, which the hover is of too. */
	readonly lead: ReactNode;
	readonly onOpenChanges: () => void;
	/** The name of the button that opens the entry's changes. */
	readonly openChanges: string;
	/** The first line of a commit's message, or what a node stands for. */
	readonly subject: string;
}

/**
 * A commit of the graph as VS Code draws it: its subject, who made it, its button while the row is
 * hovered or focused, and its references; or the incoming or outgoing changes.
 */
export function ScmGraphEntryRow({
	author,
	entry,
	focused,
	highlights,
	hover,
	lead,
	onOpenChanges,
	openChanges,
	subject,
}: ScmGraphEntryRowProps): ReactNode {
	const { commit, row } = entry;
	const labels = scmGraphLabels(row.references);
	const matched = scmGraphHighlights(highlights, { message: commit?.message ?? '', subject });
	const content = (
		<>
			{lead}
			<span className={styles['label']} data-current={row.kind === 'head' ? '' : undefined}>
				<span className={styles['subject']}>
					<VirtualTreeLabel highlights={matched.subject} text={subject} />
				</span>
				{author === '' ? null : (
					<span className={styles['author']}>
						<VirtualTreeLabel highlights={matched.author} text={author} />
					</span>
				)}
			</span>
			<span className={styles['actions']}>
				<VirtualTreeRowAction icon='diff-multiple' label={openChanges} onRun={onOpenChanges} />
			</span>
			{labels.length === 0 ? null : (
				<span className={styles['badges']}>
					{labels.map((label) => (
						<ScmGraphBadge
							clipped
							key={`${label.color ?? ''} ${label.icon} ${label.name ?? ''}`}
							label={label}
						/>
					))}
				</span>
			)}
		</>
	);
	if (commit === null) {
		return (
			<span className={styles['root']} data-focused={focused ? '' : undefined}>
				{content}
			</span>
		);
	}
	return (
		<HoverCardTrigger
			delay={HOVER_DELAY_MS}
			handle={hover}
			payload={entry}
			render={<span className={styles['root']} data-focused={focused ? '' : undefined} />}
		>
			{content}
		</HoverCardTrigger>
	);
}
