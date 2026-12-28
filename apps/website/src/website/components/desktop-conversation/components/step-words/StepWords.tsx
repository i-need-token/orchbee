import { agentConversationMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { LineCounts } from '../line-counts/LineCounts';
import styles from './StepWords.module.css';

/** A step of an Agent's: a file it read, one it edited or created, with by how many lines, or a command
 * it ran, by what the Agent says it was for. */
export type DesktopAgentStep =
	| { readonly read: string }
	| { readonly edited: string; readonly added: number; readonly removed: number }
	| { readonly created: string; readonly added: number; readonly removed: number }
	| { readonly ran: string };

const messages = agentConversationMessages;

/** What a step on a file says, done and while it goes on, and the file. */
function fileStep(step: Exclude<DesktopAgentStep, { readonly ran: string }>): {
	readonly did: MessageDescriptor;
	readonly does: MessageDescriptor;
	readonly file: string;
} {
	if ('read' in step)
		return { did: messages.stepRead, does: messages.stepReading, file: step.read };
	if ('edited' in step)
		return { did: messages.stepEdit, does: messages.stepEditing, file: step.edited };
	return { did: messages.stepCreate, does: messages.stepWriting, file: step.created };
}

/** What a step did, or does while it goes on (`now`), in the product's words around what it acts on, and
 * the lines it changes. */
export function StepWords({
	step,
	now = false,
}: {
	step: DesktopAgentStep;
	now?: boolean;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	if ('ran' in step) return <span className={styles['subject']}>{step.ran}</span>;
	const { did, does, file } = fileStep(step);
	return (
		<>
			<span>
				{t(now ? does : did, {
					name: (
						<span className={styles['subject']} key='name'>
							{file}
						</span>
					),
				})}
			</span>
			{'added' in step ? <LineCounts added={step.added} removed={step.removed} /> : null}
		</>
	);
}
