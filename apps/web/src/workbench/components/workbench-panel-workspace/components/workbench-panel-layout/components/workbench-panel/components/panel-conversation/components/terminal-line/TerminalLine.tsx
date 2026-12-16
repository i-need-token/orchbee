import {
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import {
	AgentStateGlyph,
	type AgentStateLook,
} from '../../../../../../../../../../../agent-state-glyph';
import styles from './TerminalLine.module.css';

interface TerminalLineProps {
	/** The look of the Agent's state while it waits for the person, who answers it in the terminal. */
	readonly waiting: AgentStateLook | null;
	readonly onSwitch: () => void;
}

/**
 * The line in the input box's place below a conversation that is only read: the person types to the
 * Agent in its terminal, which the line switches to, and it says so when the Agent waits for them.
 */
export function TerminalLine({ onSwitch, waiting }: TerminalLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='workbench-conversation-terminal-line'>
			<div className={styles['line']}>
				{waiting === null ? null : <AgentStateGlyph status={waiting} />}
				<span className={styles['text']} data-waiting={waiting !== null || undefined} role='status'>
					{intl.formatMessage(
						waiting === null
							? workbenchMessages.panelConversationTypeInTerminal
							: workbenchMessages.panelConversationWaitingInTerminal,
					)}
				</span>
				<Button size='xs' variant={waiting === null ? 'outline' : 'default'} onClick={onSwitch}>
					{intl.formatMessage(agentConversationNavigationMessages.switchToTerminal)}
				</Button>
			</div>
		</div>
	);
}
