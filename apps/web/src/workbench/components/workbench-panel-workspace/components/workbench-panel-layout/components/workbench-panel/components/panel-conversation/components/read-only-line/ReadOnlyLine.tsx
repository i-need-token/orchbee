import { useOrchbeeIntl, workbenchMessages, type MessageDescriptor } from '@orchbee/i18n';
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
	/**
	 * Whether what the Agent draws itself shows above in the conversation for what it waits on, which
	 * the person deals with before anything else.
	 */
	readonly dealtWithAbove: boolean;
	/** The look of the Agent's state while it waits for the person; null while it does not. */
	readonly waiting: AgentStateLook | null;
	/** Shows the Agent's own input box above, to type to it directly; null where it shows or cannot. */
	readonly onTypeDirectly: (() => void) | null;
}

/**
 * The line in the input box's place below a conversation the person cannot send to from here: it says
 * so, and that the Agent waits for them while it does, with the way to type to the Agent directly in
 * the conversation's place for what the Agent draws itself.
 */
export function ReadOnlyLine({
	agent,
	dealtWithAbove,
	onTypeDirectly,
	waiting,
}: ReadOnlyLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	let text: MessageDescriptor = workbenchMessages.panelConversationNotSendable;
	if (dealtWithAbove) text = workbenchMessages.panelConversationDealWithAbove;
	else if (waiting !== null) text = workbenchMessages.panelConversationWaitingUnshown;
	return (
		<div className={styles['root']} data-slot='workbench-conversation-read-only-line'>
			<div className={styles['line']}>
				{waiting === null ? null : <AgentStateGlyph status={waiting} />}
				<span className={styles['text']} data-waiting={waiting !== null || undefined} role='status'>
					{intl.formatMessage(text, { agent })}
				</span>
				{onTypeDirectly === null ? null : (
					<Button
						size='xs'
						variant={waiting === null ? 'outline' : 'default'}
						onClick={onTypeDirectly}
					>
						{intl.formatMessage(workbenchMessages.panelConversationTypeDirectly, { agent })}
					</Button>
				)}
			</div>
		</div>
	);
}
