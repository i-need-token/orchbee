import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import { markedInvisibles } from '../../../../../../../../../agent-conversation-policy';
import styles from './MarkedCommand.module.css';

interface MarkedCommandProps {
	readonly command: string;
}

/**
 * A command exactly as it runs: all of it, wrapped and never shortened, with each character no one
 * could see, direction controls among them, as a mark that names its code, and how many there are.
 */
export function MarkedCommand({ command }: MarkedCommandProps): ReactNode {
	const intl = useOrchbeeIntl();
	const parts = useMemo(() => markedInvisibles(command), [command]);
	let marks = 0;
	for (const part of parts) if (part.kind === 'invisible') marks += 1;
	return (
		<div className={styles['root']}>
			<pre
				aria-label={intl.formatMessage(agentConversationRequestsMessages.commandLabel)}
				className={styles['command']}
			>
				{parts.map((part, index) =>
					part.kind === 'text' ? (
						<span key={index}>{part.text}</span>
					) : (
						<span key={index} className={styles['mark']}>
							{part.code}
						</span>
					),
				)}
			</pre>
			{marks === 0 ? null : (
				<p className={styles['marks']}>
					{intl.formatMessage(agentConversationRequestsMessages.invisibleCount, { count: marks })}
				</p>
			)}
		</div>
	);
}
