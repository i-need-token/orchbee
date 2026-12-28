import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import styles from './CompareCards.module.css';
import { AgentListWindow } from './components/agent-list-window/AgentListWindow';
import { CompareCard } from './components/compare-card/CompareCard';
import { TerminalPile } from './components/terminal-pile/TerminalPile';

/** What Orchbee changes for someone who has many Agents open: two cards side by side with the same ten
 * Agents, one of which asks the person something. */
export function CompareCards(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['cards']}>
			<CompareCard
				title={t(messages.compareTerminals)}
				lead={t(messages.compareTerminalsLead)}
				look='quiet'
			>
				<TerminalPile label={t(messages.compareTerminalsPicture)} />
			</CompareCard>
			<CompareCard
				title={t(messages.compareOrchbee)}
				lead={t(messages.compareOrchbeeLead)}
				look='petrol'
			>
				<div className={styles['window']}>
					<AgentListWindow label={t(messages.compareOrchbeePicture)} />
				</div>
			</CompareCard>
		</div>
	);
}
