import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, type ReactNode } from 'react';

import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import type { GitGraphCommands } from '../../../../operations/GitGraphCommands';
import styles from './GraphDialogCommand.module.css';

interface GraphDialogCommandProps {
	readonly command: string;
	readonly copy: GitGraphCommands['copy'];
}

/** The Git command a dialog stands for, for those who know it or want to, whole and copyable. */
export function GraphDialogCommand({ command, copy }: GraphDialogCommandProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [tried, setTried] = useState<{ readonly command: string; readonly worked: boolean } | null>(
		null,
	);
	// Another choice makes another command, which nobody has copied yet.
	const result = tried?.command === command ? tried : null;
	const copied = result?.worked === true;
	return (
		<div
			aria-label={intl.formatMessage(gitGraphOperationsMessages.dialogCommand)}
			className={styles['root']}
			role='group'
		>
			<code className={styles['command']}>{command}</code>
			<GitGraphTool
				icon={copied ? 'check' : 'copy'}
				label={intl.formatMessage(
					copied
						? gitGraphOperationsMessages.dialogCopied
						: gitGraphOperationsMessages.dialogCopyCommand,
				)}
				onBlur={() => setTried(null)}
				onClick={() => {
					void copy(command).then((worked) => setTried({ command, worked }));
				}}
			/>
			{result === null || copied ? null : (
				<p className={styles['failure']} role='alert'>
					{intl.formatMessage(gitGraphOperationsMessages.failureCopy)}
				</p>
			)}
		</div>
	);
}
