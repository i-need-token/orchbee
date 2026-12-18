import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { MarkedCommand } from '../marked-command/MarkedCommand';
import styles from './UnshownCommand.module.css';

interface UnshownCommandProps {
	readonly command: string;
	/** What the Agent calls the subagent that asks; null where it has no name. */
	readonly subagent: string | null;
}

/** The command a subagent asks to run where what the Agent draws itself, right under it, names only the tool. */
export function UnshownCommand({ command, subagent }: UnshownCommandProps): ReactNode {
	const intl = useOrchbeeIntl();
	const messages = agentConversationRequestsMessages;
	return (
		<div className={styles['root']}>
			<p className={styles['words']}>
				{subagent === null
					? intl.formatMessage(messages.unshownCommandUnnamed)
					: intl.formatMessage(messages.unshownCommand, { name: subagent })}
			</p>
			<MarkedCommand command={command} />
		</div>
	);
}
