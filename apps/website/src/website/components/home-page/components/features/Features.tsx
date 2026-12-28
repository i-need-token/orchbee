import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { CONVERSATION_REQUESTS_URL } from '../../../../release';
import { SectionHead } from '../../../section-head/SectionHead';
import { TextLink } from '../../../text-link/TextLink';
import { AgentMarks } from './components/agent-marks/AgentMarks';
import { CommandsPicture } from './components/commands-picture/CommandsPicture';
import { CompareCards } from './components/compare-cards/CompareCards';
import { ConversationWindow } from './components/conversation-window/ConversationWindow';
import { FeatureCard } from './components/feature-card/FeatureCard';
import { GraphPicture } from './components/graph-picture/GraphPicture';
import { MachinesPicture } from './components/machines-picture/MachinesPicture';
import { PortsPicture } from './components/ports-picture/PortsPicture';
import { ReviewPicture } from './components/review-picture/ReviewPicture';
import { SearchPicture } from './components/search-picture/SearchPicture';
import { SessionWindows } from './components/session-windows/SessionWindows';
import { SubAgentsWindow } from './components/sub-agents-window/SubAgentsWindow';
import { TabsPicture } from './components/tabs-picture/TabsPicture';
import { ThemesPicture } from './components/themes-picture/ThemesPicture';
import { WorktreesPicture } from './components/worktrees-picture/WorktreesPicture';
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
				<div className={styles['field']}>
					<div className={styles['whole']}>
						<ConversationWindow label={t(messages.conversationPicture)} />
					</div>
				</div>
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
					<div className={styles['broad']}>
						<FeatureCard title={t(messages.worktreesTitle)} lead={t(messages.worktreesLead)}>
							<WorktreesPicture label={t(messages.worktreesPicture)} />
						</FeatureCard>
					</div>
					<FeatureCard title={t(messages.commandsTitle)} lead={t(messages.commandsLead)}>
						<CommandsPicture label={t(messages.commandsPicture)} />
					</FeatureCard>
					<FeatureCard title={t(messages.searchTitle)} lead={t(messages.searchLead)}>
						<SearchPicture label={t(messages.searchPicture)} />
					</FeatureCard>
					<div className={styles['broad']}>
						<FeatureCard title={t(messages.tabsTitle)} lead={t(messages.tabsLead)}>
							<TabsPicture label={t(messages.tabsPicture)} />
						</FeatureCard>
					</div>
					<div className={styles['broad']}>
						<FeatureCard title={t(messages.reviewTitle)} lead={t(messages.reviewLead)}>
							<ReviewPicture label={t(messages.reviewPicture)} />
						</FeatureCard>
					</div>
					<FeatureCard title={t(messages.portsTitle)} lead={t(messages.portsLead)}>
						<PortsPicture label={t(messages.portsPicture)} />
					</FeatureCard>
					<FeatureCard title={t(messages.machinesTitle)} lead={t(messages.machinesLead)}>
						<MachinesPicture label={t(messages.machinesPicture)} />
					</FeatureCard>
					<div className={styles['broad']}>
						<FeatureCard title={t(messages.graphTitle)} lead={t(messages.graphLead)}>
							<GraphPicture label={t(messages.graphPicture)} />
						</FeatureCard>
					</div>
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
