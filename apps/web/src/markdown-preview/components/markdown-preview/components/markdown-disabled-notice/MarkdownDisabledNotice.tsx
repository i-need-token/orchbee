import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './MarkdownDisabledNotice.module.css';

/** Says, as VS Code's preview does, that the document has content which the preview does not load. */
export function MarkdownDisabledNotice(): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<p className={styles['notice']} role='note'>
				{intl.formatMessage(markdownPreviewMessages.disabled)}
			</p>
		</div>
	);
}
