import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ThinkingSwitchRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './ThinkingSwitch.module.css';

interface ThinkingSwitchProps {
	readonly row: ThinkingSwitchRow;
}

/**
 * At the top of an opened process that thought in words, the switch that shows that thinking where
 * it happened, in every process of the conversation at once.
 */
export function ThinkingSwitch({ row }: ThinkingSwitchProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { setThinking } = useConversationView();
	return (
		<label className={styles['root']}>
			<Switch checked={row.on} size='sm' onCheckedChange={(on) => setThinking(row, on)} />
			{intl.formatMessage(agentConversationMessages.thinkingShow, { count: row.count })}
		</label>
	);
}
