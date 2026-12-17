import {
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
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
	/**
	 * Whether the Agent's terminal shows above in the conversation for what the Agent waits on, which
	 * the person deals with before anything else.
	 */
	readonly dealtWithAbove: boolean;
	/** The look of the Agent's state while it waits for the person, who answers it in the terminal. */
	readonly waiting: AgentStateLook | null;
	/** Opens the Agent's terminal in the conversation to type in; null where it is open or cannot be. */
	readonly onTypeHere: (() => void) | null;
	readonly onSwitch: () => void;
}

/**
 * The line in the input box's place below a conversation that is only read: the person types to the
 * Agent in its terminal, which the line switches to or opens in the conversation, and it says so when
 * the Agent waits for them.
 */
export function TerminalLine({
	dealtWithAbove,
	onSwitch,
	onTypeHere,
	waiting,
}: TerminalLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	let text: MessageDescriptor = workbenchMessages.panelConversationTypeInTerminal;
	if (dealtWithAbove) text = workbenchMessages.panelConversationDealWithAbove;
	else if (waiting !== null) text = workbenchMessages.panelConversationWaitingInTerminal;
	return (
		<div className={styles['root']} data-slot='workbench-conversation-terminal-line'>
			<div className={styles['line']}>
				{waiting === null ? null : <AgentStateGlyph status={waiting} />}
				<span className={styles['text']} data-waiting={waiting !== null || undefined} role='status'>
					{intl.formatMessage(text)}
				</span>
				{onTypeHere === null ? null : (
					<Button size='xs' variant='outline' onClick={onTypeHere}>
						{intl.formatMessage(workbenchMessages.panelConversationTypeHere)}
					</Button>
				)}
				<Button
					size='xs'
					variant={waiting === null || dealtWithAbove ? 'outline' : 'default'}
					onClick={onSwitch}
				>
					{intl.formatMessage(agentConversationNavigationMessages.switchToTerminal)}
				</Button>
			</div>
		</div>
	);
}
