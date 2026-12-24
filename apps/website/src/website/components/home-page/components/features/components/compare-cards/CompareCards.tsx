import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Figure } from '../../../../../figure/Figure';
import { FeatureCard } from '../feature-card/FeatureCard';
import { SIGHT } from './compare-story';
import styles from './CompareCards.module.css';
import { AgentListWindow } from './components/agent-list-window/AgentListWindow';
import { TerminalPile } from './components/terminal-pile/TerminalPile';

/** What Orchbee changes for someone who has many Agents open: two cards side by side, one question to
 * the person, and how it is found in each. */
export function CompareCards(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<Figure story={SIGHT}>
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
					look='cobalt'
				>
					<div className={styles['window']}>
						<AgentListWindow label={t(messages.compareOrchbeePicture)} />
					</div>
				</FeatureCard>
			</div>
		</Figure>
	);
}
