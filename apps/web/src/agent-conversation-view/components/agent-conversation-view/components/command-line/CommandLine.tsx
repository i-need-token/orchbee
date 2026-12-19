import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { CopyButton } from '../copy-button/CopyButton';
import styles from './CommandLine.module.css';

interface CommandLineProps {
	readonly command: string;
}

/**
 * A command the Agent ran, all of it after a quiet prompt, wrapped, with a button that copies it;
 * the box it stands in is its holder's.
 */
export function CommandLine({ command }: CommandLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<span aria-hidden className={styles['prompt']}>
				$
			</span>
			<pre className={styles['text']}>{withoutDirectionControls(command)}</pre>
			<span className={styles['copy']}>
				<CopyButton
					label={intl.formatMessage(agentConversationMessages.copyCommand)}
					text={() => command}
				/>
			</span>
		</div>
	);
}
