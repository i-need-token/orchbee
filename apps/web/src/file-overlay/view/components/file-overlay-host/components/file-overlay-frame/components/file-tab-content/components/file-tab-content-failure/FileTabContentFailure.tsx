import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './FileTabContentFailure.module.css';

interface FileTabContentFailureProps {
	/** Loads what failed to load again. */
	readonly onRetry: () => void;
}

/** Says that what shows a tab's file failed to load, as VS Code says an editor failed to open. */
export function FileTabContentFailure({ onRetry }: FileTabContentFailureProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='file-tab-content-failure'>
			<p className={styles['message']}>{intl.formatMessage(codeEditorMessages.failed)}</p>
			<Button size='sm' variant='outline' onClick={onRetry}>
				{intl.formatMessage(codeEditorMessages.retry)}
			</Button>
		</div>
	);
}
