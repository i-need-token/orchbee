import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { type ChangesRow, CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { ChangedFileLine } from '../changed-file-line/ChangedFileLine';
import { ChangesCard } from '../changes-card/ChangesCard';
import { LineCounts } from '../line-counts/LineCounts';
import styles from './ChangesList.module.css';

interface ChangesListProps {
	readonly row: ChangesRow;
}

/**
 * The files a turn changed with its editing tools, on a quiet surface under its answer: how many and
 * by how many lines, then the first few, and the rest once asked for. A press on a file shows what the
 * turn changed in it in a card by the list, which stays in sight for the next file, so that reading
 * the changes never moves the conversation; the file that shows is marked, and another press on it
 * puts the card away.
 */
export function ChangesList({ row }: ChangesListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { changes, closeChanges, showChanges, toggle } = useConversationView();
	const { turn } = row;
	const inSight = useSyncExternalStore(changes.subscribe, () => changes.fileOf(turn));
	const card = useSyncExternalStore(changes.subscribe, () => changes.cardAt(row.key));
	const limit = CONVERSATION_LIMITS.changedFiles;
	const files = row.open ? row.files : row.files.slice(0, limit);
	return (
		<>
			<div className={styles['root']}>
				<button
					aria-expanded={inSight !== null}
					className={styles['header']}
					type='button'
					onClick={() => (inSight === null ? showChanges(row, null) : closeChanges())}
				>
					<span className={styles['title']}>
						{intl.formatMessage(agentConversationMessages.changesTitle, {
							count: row.files.length,
						})}
					</span>
					<LineCounts added={row.added} removed={row.removed} />
				</button>
				{row.base === null ? null : <p className={styles['base']}>{row.base}</p>}
				<ul className={styles['list']}>
					{files.map((file) => (
						<li key={file.path} className={styles['file']}>
							<ChangedFileLine
								added={file.added}
								created={file.created}
								deleted={file.deleted}
								movedTo={file.movedTo}
								opens={{
									kind: 'changes',
									press: () => {
										if (inSight === file.path) closeChanges();
										else showChanges(row, file.path);
									},
									shown: inSight === file.path,
								}}
								path={file.path}
								place={file.place}
								removed={file.removed}
							/>
						</li>
					))}
				</ul>
				{row.files.length > limit ? (
					<button
						aria-expanded={row.open}
						className={styles['more']}
						type='button'
						onClick={() => toggle(row, !row.open)}
					>
						{row.open
							? intl.formatMessage(agentConversationMessages.showLess)
							: intl.formatMessage(agentConversationMessages.changesMore, {
									count: row.files.length - limit,
								})}
						{row.open ? null : <ProductIcon name='chevron-down' size='disclosure' />}
					</button>
				) : null}
			</div>
			{card === null ? null : (
				<ChangesCard
					card={card}
					files={row.files.filter(({ path }) => path === card.path)}
					row={row}
				/>
			)}
		</>
	);
}
