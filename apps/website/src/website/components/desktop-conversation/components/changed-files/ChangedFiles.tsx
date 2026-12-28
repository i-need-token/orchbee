import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopFileIcon, type DesktopFileType } from '../../../desktop-file-icon/DesktopFileIcon';
import { ProductIcon } from '../../../product-icon/ProductIcon';
import { LineCounts } from '../line-counts/LineCounts';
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
				<span className={styles['counts']}>
					<LineCounts added={added} removed={removed} />
				</span>
			</span>
			{files.map((file) => (
				<span className={styles['file']} key={file.name}>
					<DesktopFileIcon type={file.type} />
					<span className={styles['path']}>
						<span className={styles['name']}>{file.name}</span>
						<span className={styles['fact']}>{file.folder}</span>
					</span>
					{file.created === true ? (
						<span className={styles['fact']}>{t(agentConversationMessages.diffCreated)}</span>
					) : null}
					<span className={styles['counts']}>
						<LineCounts added={file.added} removed={file.removed} />
					</span>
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
