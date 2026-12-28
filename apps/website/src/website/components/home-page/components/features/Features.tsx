import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { CONVERSATION_REQUESTS_URL } from '../../../../release';
import { SectionHead } from '../../../section-head/SectionHead';
import { TextLink } from '../../../text-link/TextLink';
import { AgentMarks } from './components/agent-marks/AgentMarks';
import { CompareCards } from './components/compare-cards/CompareCards';
import { ConversationPictures } from './components/conversation-pictures/ConversationPictures';
import { FeatureCard } from './components/feature-card/FeatureCard';
import { SessionWindows } from './components/session-windows/SessionWindows';
import { SubAgentsWindow } from './components/sub-agents-window/SubAgentsWindow';
import { ThemesPicture } from './components/themes-picture/ThemesPicture';
import styles from './Features.module.css';

// Under the demo, one thought at a time, each a sentence and a picture that stands still, in the order a
// visitor asks: which Agents it runs; what it changes for someone who has many of them open; what an
// Agent looks like as a conversation; how far one prompt goes; where the Agents are once the window is
// closed; what else there is to work with; and that it can look the way they like.
export function Features(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['features']}>
			<section className={styles['section']}>
				<SectionHead title={t(messages.agentsTitle)} lead={t(messages.agentsLead)} />
				<AgentMarks />
			</section>
			<section className={styles['section']} aria-label={t(messages.compareLabel)}>
				<CompareCards />
			</section>
			<section className={styles['section']}>
				<SectionHead
					title={t(messages.conversationTitle)}
					lead={t(messages.conversationLead)}
					note={t(messages.conversationAgents, {
						issue: (chunks: readonly ReactNode[]) => (
							<TextLink href={CONVERSATION_REQUESTS_URL}>{chunks}</TextLink>
						),
					})}
				/>
				<ConversationPictures />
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
						terminalName={t(messages.backTerminal)}
					/>
				</div>
			</section>
			<section className={styles['section']}>
				<SectionHead title={t(messages.moreTitle)} lead={t(messages.moreLead)} />
				<div className={styles['cards']}>
					<FeatureCard
						name='worktrees'
						title={t(messages.worktreesTitle)}
						lead={t(messages.worktreesLead)}
						picture={t(messages.worktreesPicture)}
					/>
					<FeatureCard
						name='commands'
						title={t(messages.commandsTitle)}
						lead={t(messages.commandsLead)}
						picture={t(messages.commandsPicture)}
					/>
					<FeatureCard
						name='search'
						title={t(messages.searchTitle)}
						lead={t(messages.searchLead)}
						picture={t(messages.searchPicture)}
					/>
					<FeatureCard
						name='tabs'
						title={t(messages.tabsTitle)}
						lead={t(messages.tabsLead)}
						picture={t(messages.tabsPicture)}
					/>
					<FeatureCard
						name='review'
						title={t(messages.reviewTitle)}
						lead={t(messages.reviewLead)}
						picture={t(messages.reviewPicture)}
					/>
					<FeatureCard
						name='ports'
						title={t(messages.portsTitle)}
						lead={t(messages.portsLead)}
						picture={t(messages.portsPicture)}
					/>
					<FeatureCard
						name='machines'
						title={t(messages.machinesTitle)}
						lead={t(messages.machinesLead)}
						picture={t(messages.machinesPicture)}
					/>
					<FeatureCard
						name='graph'
						title={t(messages.graphTitle)}
						lead={t(messages.graphLead)}
						picture={t(messages.graphPicture)}
					/>
				</div>
			</section>
			<section className={styles['section']}>
				<SectionHead title={t(messages.themesTitle)} lead={t(messages.themesLead)} />
				<div className={styles['field']}>
					<div className={styles['themes']}>
						<ThemesPicture label={t(messages.themesPicture)} />
					</div>
				</div>
			</section>
		</div>
	);
}
