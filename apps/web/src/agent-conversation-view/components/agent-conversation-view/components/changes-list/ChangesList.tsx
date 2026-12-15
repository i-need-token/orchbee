import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../conversation-display-policy';
import type { ChangesRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './ChangesList.module.css';

interface ChangesListProps {
	readonly row: ChangesRow;
}

/**
 * The files a turn changed with its editing tools, under its answer: the first few, and the rest
 * once asked for, in a list that scrolls. A file's name shows the step that changed it.
 */
export function ChangesList({ row }: ChangesListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { reveal, toggle } = useConversationView();
	const limit = CONVERSATION_LIMITS.changedFiles;
	const files = row.open ? row.files : row.files.slice(0, limit);
	const scope = row.turn ?? row.key;
	return (
		<div className={styles['root']}>
			<p className={styles['title']}>
				{intl.formatMessage(agentConversationMessages.changesTitle, { count: row.files.length })}
				{row.added === null ? null : (
					<span className={styles['added']}>
						{intl.formatMessage(agentConversationMessages.linesAdded, { count: row.added })}
					</span>
				)}
				{row.removed === null ? null : (
					<span className={styles['fact']}>
						{intl.formatMessage(agentConversationMessages.linesRemoved, { count: row.removed })}
					</span>
				)}
			</p>
			<ul className={styles['list']} data-open={row.open ? '' : undefined}>
				{files.map((file) => (
					<li key={file.path} className={styles['file']}>
						<a
							className={styles['name']}
							role='link'
							tabIndex={0}
							onClick={() => reveal(scope, [...file.opens, file.step], file.step)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') reveal(scope, [...file.opens, file.step], file.step);
							}}
						>
							{file.name}
						</a>
						{file.added === null ? null : (
							<span className={styles['added']}>
								{intl.formatMessage(agentConversationMessages.linesAdded, { count: file.added })}
							</span>
						)}
						{file.removed === null ? null : (
							<span className={styles['fact']}>
								{intl.formatMessage(agentConversationMessages.linesRemoved, {
									count: file.removed,
								})}
							</span>
						)}
						{file.created ? (
							<span className={styles['fact']}>
								{intl.formatMessage(agentConversationMessages.diffCreated)}
							</span>
						) : null}
						{file.deleted ? (
							<span className={styles['fact']}>
								{intl.formatMessage(agentConversationMessages.diffDeleted)}
							</span>
						) : null}
						{file.movedTo === null ? null : (
							<span className={styles['fact']}>
								{intl.formatMessage(agentConversationMessages.diffRenamedTo, {
									name: file.movedTo,
								})}
							</span>
						)}
					</li>
				))}
			</ul>
			{row.files.length > limit ? (
				<button className={styles['toggle']} type='button' onClick={() => toggle(row, !row.open)}>
					{row.open
						? intl.formatMessage(agentConversationMessages.showLess)
						: intl.formatMessage(agentConversationMessages.changesMore, {
								count: row.files.length - limit,
							})}
				</button>
			) : null}
		</div>
	);
}
