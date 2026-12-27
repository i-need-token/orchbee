import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopFileIcon, type DesktopFileType } from '../../../desktop-file-icon/DesktopFileIcon';
import { ProductIcon } from '../../../product-icon/ProductIcon';
import styles from './ChangedFiles.module.css';

/** A file a turn changed: its type, its name, the folder it is in, whether the Agent created it, and by
 * how many lines it changed. */
export interface DesktopChangedFile {
	readonly type: DesktopFileType;
	readonly name: string;
	readonly folder: string;
	readonly created?: boolean;
	readonly added: number;
	readonly removed: number;
}

/** The files a turn changed, on a surface of their own: how many and by how many lines, the first of
 * them, a line each, and how many `more` there are. */
export function ChangedFiles({
	files,
	more = 0,
	added,
	removed,
}: {
	files: readonly DesktopChangedFile[];
	more?: number | undefined;
	added: number;
	removed: number;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['changes']}>
			<span className={styles['header']}>
				{t(agentConversationMessages.changesTitle, { count: files.length + more })}
				<LineCounts added={added} removed={removed} />
			</span>
			{files.map((file) => (
				<span className={styles['file']} key={file.name}>
					<DesktopFileIcon type={file.type} />
					<span className={styles['name']}>{file.name}</span>
					<span className={styles['fact']}>{file.folder}</span>
					{file.created === true ? (
						<span className={styles['fact']}>{t(agentConversationMessages.diffCreated)}</span>
					) : null}
					<LineCounts added={file.added} removed={file.removed} />
				</span>
			))}
			{more === 0 ? null : (
				<span className={styles['more']}>
					{t(agentConversationMessages.changesMore, { count: more })}
					<ProductIcon name='chevron-down' size='disclosure' />
				</span>
			)}
		</div>
	);
}

function LineCounts({ added, removed }: { added: number; removed: number }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<span className={styles['counts']}>
			<span className={styles['added']}>
				{t(agentConversationMessages.linesAdded, { count: added })}
			</span>
			<span className={styles['removed']}>
				{t(agentConversationMessages.linesRemoved, { count: removed })}
			</span>
		</span>
	);
}
