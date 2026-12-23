import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import type { GitWorktree } from '../../../../../file-session';
import type { GraphPlace } from '../../../../types/git-graph-host';
import { changesCounted, worktreeName } from '../../../../utils/worktree-text';
import styles from './GitGraphWorktreeFacts.module.css';

interface GitGraphWorktreeFactsProps {
	/** Opens it in a Workspace of its own; null where that cannot be done. */
	readonly onOpen: (() => void) | null;
	readonly onShowPlace: (place: GraphPlace) => void;
	/** The Workspace that stands in it; undefined for none. */
	readonly place: GraphPlace | undefined;
	readonly worktree: GitWorktree;
}

/** What is uncommitted in another working tree, who works there, and the way there. */
export function GitGraphWorktreeFacts({
	onOpen,
	onShowPlace,
	place,
	worktree,
}: GitGraphWorktreeFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<h2 className={styles['subject']}>
				{intl.formatMessage(gitGraphMessages.uncommittedIn, {
					count: changesCounted(worktree.changes),
					name: worktreeName(worktree),
				})}
			</h2>
			<span className={styles['quiet']}>
				{intl.formatMessage(gitGraphMessages.worktreeAt, { path: worktree.path })}
			</span>
			{place === undefined || place.agents.length === 0 ? null : (
				<ul className={styles['agents']}>
					{place.agents.map(({ id, label, look }) => (
						<li className={styles['agent']} key={id}>
							<AgentStateGlyph status={look} />
							{label}
						</li>
					))}
				</ul>
			)}
			{place === undefined ? (
				onOpen === null ? null : (
					<Button className={styles['go']} size='xs' variant='secondary' onClick={onOpen}>
						<ProductIcon name='worktree' />
						{intl.formatMessage(gitGraphMessages.worktreeOpenNew)}
					</Button>
				)
			) : (
				<Button
					className={styles['go']}
					size='xs'
					variant='secondary'
					onClick={() => onShowPlace(place)}
				>
					<ProductIcon name='arrow-right' />
					{intl.formatMessage(gitGraphMessages.worktreeOpen, { name: place.name })}
				</Button>
			)}
		</div>
	);
}
