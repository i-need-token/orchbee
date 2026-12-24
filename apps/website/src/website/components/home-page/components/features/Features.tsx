import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { SectionHead } from '../../../section-head/SectionHead';
import { AgentMarquee } from './components/agent-marquee/AgentMarquee';
import { CompareCards } from './components/compare-cards/CompareCards';
import { FeatureCard } from './components/feature-card/FeatureCard';
import { GraphWindow } from './components/graph-window/GraphWindow';
import { MachinesWindow } from './components/machines-window/MachinesWindow';
import { PortsWindow } from './components/ports-window/PortsWindow';
import { ReviewWindow } from './components/review-window/ReviewWindow';
import { SessionWindows } from './components/session-windows/SessionWindows';
import { SubAgentsWindow } from './components/sub-agents-window/SubAgentsWindow';
import styles from './Features.module.css';

// Under the demo, one thought at a time, each a sentence and a picture that moves, in the order a
// visitor asks: which Agents it runs; what it changes for someone who has many of them open; how far one
// prompt goes; where the Agents are once the window is closed; then what else there is to work with.
export function Features(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['features']}>
			<section className={styles['section']}>
				<SectionHead title={t(messages.agentsTitle)} lead={t(messages.agentsLead)} />
				<AgentMarquee />
			</section>
			<section className={styles['section']} aria-label={t(messages.compareLabel)}>
				<CompareCards />
			</section>
			<section className={styles['section']}>
				<SectionHead title={t(messages.crewTitle)} lead={t(messages.crewLead)} />
				<div className={styles['field']}>
					<div className={styles['wide']}>
						<SubAgentsWindow label={t(messages.crewPicture)} />
					</div>
				</div>
			</section>
			<section className={styles['section']}>
				<SectionHead title={t(messages.backTitle)} lead={t(messages.backLead)} />
				<div className={styles['pair']}>
					<SessionWindows
						label={t(messages.backPicture)}
						appName={t(messages.backApp)}
						closedNote={t(messages.backClosed)}
						terminalName={t(messages.backTerminal)}
					/>
				</div>
			</section>
			<section className={styles['cards']} aria-label={t(messages.moreLabel)}>
				<div className={styles['broad']}>
					<FeatureCard title={t(messages.reviewTitle)} lead={t(messages.reviewLead)}>
						<div className={styles['tall']}>
							<ReviewWindow label={t(messages.reviewPicture)} />
						</div>
					</FeatureCard>
				</div>
				<FeatureCard title={t(messages.portsTitle)} lead={t(messages.portsLead)}>
					<div className={styles['fitting']}>
						<PortsWindow label={t(messages.portsPicture)} />
					</div>
				</FeatureCard>
				<FeatureCard title={t(messages.graphTitle)} lead={t(messages.graphLead)}>
					<div className={styles['fitting']}>
						<GraphWindow label={t(messages.graphPicture)} />
					</div>
				</FeatureCard>
				<div className={styles['broad']}>
					<FeatureCard title={t(messages.machinesTitle)} lead={t(messages.machinesLead)}>
						<div className={styles['window']}>
							<MachinesWindow label={t(messages.machinesPicture)} />
						</div>
					</FeatureCard>
				</div>
			</section>
		</div>
	);
}
