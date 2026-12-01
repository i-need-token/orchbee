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

interface ScmGraphEntryRowProps {
	/** Who made a commit, or the branch a node's changes lead to. */
	readonly author: string;
	readonly entry: ScmGraphEntry;
	/** Whether the row holds the tree's focus, which shows its button as a hover does. */
	readonly focused: boolean;
	/** The entry's lanes. */
	readonly lead: ReactNode;
	/** Where the find matched the row's label. */
	readonly match: Pick<VirtualTreeRowState, 'highlightedLabel' | 'highlights'>;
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
	lead,
	match,
	onOpenChanges,
	openChanges,
	subject,
}: ScmGraphEntryRowProps): ReactNode {
	const { commit, row } = entry;
	const labels = scmGraphLabels(row.references);
	const matched = scmGraphHighlights(match, { message: commit?.message ?? '', subject });
	return (
		<span className={styles['root']} data-focused={focused ? '' : undefined}>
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
		</span>
	);
}
