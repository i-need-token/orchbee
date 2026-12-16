import { useOrchbeeIntl } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { PreviewNotice } from '../../../../../../PreviewNotice';
import styles from './NoticeLine.module.css';

interface NoticeLineProps {
	readonly notice: PreviewNotice;
}

/**
 * The page's word on a press it cannot carry out, over the top of the conversation. It takes no keys
 * and lets presses through, and a screen reader reads it out.
 */
export function NoticeLine({ notice }: NoticeLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const message = useSyncExternalStore(notice.subscribe, notice.message);
	return (
		<div className={styles['root']} role='status'>
			{message === null ? null : (
				<span className={styles['text']}>{intl.formatMessage(message)}</span>
			)}
		</div>
	);
}
