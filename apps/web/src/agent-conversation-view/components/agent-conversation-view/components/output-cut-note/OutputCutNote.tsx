import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationOutputCut } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { useAgentName } from '../../hooks/useAgentName';
import styles from './OutputCutNote.module.css';

interface OutputCutNoteProps {
	readonly cut: ConversationOutputCut;
}

/** Under an output that is not all the tool printed: that the Agent kept only part, or where the rest is. */
export function OutputCutNote({ cut }: OutputCutNoteProps): ReactNode {
	const intl = useOrchbeeIntl();
	const agent = useAgentName();
	return (
		<p className={styles['root']}>
			{cut.kind === 'agent'
				? intl.formatMessage(agentConversationMessages.detailsOutputCut, { agent })
				: intl.formatMessage(agentConversationMessages.detailsOutputFile, {
						path: (
							<code key='path' className={styles['path']}>
								{withoutDirectionControls(cut.path)}
							</code>
						),
					})}
		</p>
	);
}
