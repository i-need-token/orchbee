import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode, RefCallback } from 'react';

import styles from './MultiDiffBinaryFile.module.css';

interface MultiDiffBinaryFileProps {
	/** Opens the file's diff by itself; null while the change has one side alone. */
	readonly onOpenDiff: (() => void) | null;
	/** What takes the keys: Open Diff, else the placeholder. */
	readonly ref: RefCallback<HTMLElement>;
}

/** VS Code's placeholder in a multi-diff for a file that is not text. */
export function MultiDiffBinaryFile({ onOpenDiff, ref }: MultiDiffBinaryFileProps): ReactNode {
	const intl = useOrchbeeIntl();
	const message = intl.formatMessage(codeEditorMessages.binaryFileChanged);
	return (
		<div
			aria-label={message}
			className={styles['root']}
			ref={onOpenDiff === null ? ref : undefined}
			role='group'
			tabIndex={onOpenDiff === null ? 0 : -1}
		>
			<span className={styles['message']}>{message}</span>
			{onOpenDiff === null ? null : (
				<Button ref={ref} size='sm' variant='secondary' onClick={onOpenDiff}>
					{intl.formatMessage(codeEditorMessages.openDiff)}
				</Button>
			)}
		</div>
	);
}
