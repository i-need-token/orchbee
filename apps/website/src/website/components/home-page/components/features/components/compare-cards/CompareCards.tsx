import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { FeatureCard } from '../feature-card/FeatureCard';
import styles from './CompareCards.module.css';
import { AgentListWindow } from './components/agent-list-window/AgentListWindow';
import { TerminalPile } from './components/terminal-pile/TerminalPile';

/** What Orchbee changes for someone who has many Agents open: two cards side by side with the same ten
 * Agents, one of which asks the person something. */
export function CompareCards(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['cards']}>
			<FeatureCard
				title={t(messages.compareTerminals)}
				lead={t(messages.compareTerminalsLead)}
				look='quiet'
			>
				<TerminalPile label={t(messages.compareTerminalsPicture)} />
			</FeatureCard>
			<FeatureCard
				title={t(messages.compareOrchbee)}
				lead={t(messages.compareOrchbeeLead)}
				look='petrol'
			>
				<div className={styles['window']}>
					<AgentListWindow label={t(messages.compareOrchbeePicture)} />
				</div>
			</FeatureCard>
		</div>
	);
}
