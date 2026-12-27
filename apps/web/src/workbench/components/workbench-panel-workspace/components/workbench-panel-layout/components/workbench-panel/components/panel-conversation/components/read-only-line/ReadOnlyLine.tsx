import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import {
	AgentStateGlyph,
	type AgentStateLook,
} from '../../../../../../../../../../../agent-state-glyph';
import styles from './ReadOnlyLine.module.css';

interface ReadOnlyLineProps {
	/** The Agent's name, as the line says it. */
	readonly agent: string;
	/** The look of the Agent's state while it waits for the person; null while it does not. */
	readonly waiting: AgentStateLook | null;
	/** Shows the terminal in the conversation's place, where the person writes to this Agent. */
	readonly onLeave: () => void;
}

/**
 * The line in the input box's place below a conversation of an Agent that takes no messages from
 * here yet: it says so, or that the Agent waits for the person while it does, with the way to the
 * terminal, where they answer it.
 */
export function ReadOnlyLine({ agent, onLeave, waiting }: ReadOnlyLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const text =
		waiting === null
			? workbenchMessages.panelConversationNotSendable
			: workbenchMessages.panelConversationWaiting;
	return (
		<div className={styles['root']} data-slot='workbench-conversation-read-only-line'>
			<div className={styles['line']}>
				{waiting === null ? null : <AgentStateGlyph status={waiting} />}
				<span className={styles['text']} data-waiting={waiting !== null || undefined} role='status'>
					{intl.formatMessage(text, { agent })}
				</span>
				<Button size='xs' variant={waiting === null ? 'secondary' : 'default'} onClick={onLeave}>
					{intl.formatMessage(workbenchMessages.panelConversationToTerminal)}
				</Button>
			</div>
		</div>
	);
}
