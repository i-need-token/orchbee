import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	type ChangedFile,
	type ChangesRow,
	CONVERSATION_LIMITS,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { ChangedFileLine } from '../changed-file-line/ChangedFileLine';
import { FileChangeBody } from '../file-change-body/FileChangeBody';
import styles from './ChangesList.module.css';

interface ChangesListProps {
	readonly row: ChangesRow;
}

/** The changes a file's line opens: each the turn made, or only its deletion where it ended so. */
function shownChanges(file: ChangedFile): ChangedFile['changes'] {
	const last = file.changes.at(-1);
	return file.deleted && last !== undefined ? [last] : file.changes;
}

/**
 * The files a turn changed with its editing tools, in a card under its answer: the first few, and
 * the rest once asked for. Each file's line opens what the turn changed in it in a popup, so that
 * reading a diff never moves the conversation.
 */
export function ChangesList({ row }: ChangesListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const limit = CONVERSATION_LIMITS.changedFiles;
	const files = row.open ? row.files : row.files.slice(0, limit);
	return (
		<div className={styles['root']}>
			<div className={styles['header']}>
				<ProductIcon name='edit' size='menu-leading' />
				<span className={styles['title']}>
					{intl.formatMessage(agentConversationMessages.changesTitle, { count: row.files.length })}
				</span>
				{row.added === null ? null : (
					<span className={styles['added']}>
						{intl.formatMessage(agentConversationMessages.linesAdded, { count: row.added })}
					</span>
				)}
				{row.removed === null ? null : (
					<span className={styles['removed']}>
						{intl.formatMessage(agentConversationMessages.linesRemoved, { count: row.removed })}
					</span>
				)}
			</div>
			{row.base === null ? null : <p className={styles['base']}>{row.base}</p>}
			<ul className={styles['list']}>
				{files.map((file, index) => (
					<li key={file.path} className={styles['file']}>
						<ChangedFileLine
							added={file.added}
							created={file.created}
							deleted={file.deleted}
							movedTo={file.movedTo}
							opens={{
								change: (
									<div className={styles['changes']}>
										{shownChanges(file).map((change, changeIndex) => (
											// A file keeps its place in the list, and its changes the order the turn
											// made them in, under which their parts are kept.
											<FileChangeBody
												key={changeIndex}
												change={change}
												part={`d${String(index)}.${String(changeIndex)}`}
												row={row}
											/>
										))}
									</div>
								),
								kind: 'popup',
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
	);
}
