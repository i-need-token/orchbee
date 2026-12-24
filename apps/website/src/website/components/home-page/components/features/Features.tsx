import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { AgentMark } from '../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../agent-mark/agent-mark-drawings';
import { SectionHead } from '../../../section-head/SectionHead';
import { AgentListWindow } from './components/agent-list-window/AgentListWindow';
import { MachinesWindow } from './components/machines-window/MachinesWindow';
import { ReviewWindow } from './components/review-window/ReviewWindow';
import { SessionWindows } from './components/session-windows/SessionWindows';
import { SubAgentsWindow } from './components/sub-agents-window/SubAgentsWindow';
import { TerminalPile } from './components/terminal-pile/TerminalPile';
import styles from './Features.module.css';

// The Agents shown by their marks, out of more than thirty that Orchbee knows.
const AGENTS = [
	'Claude Code',
	'Codex',
	'Antigravity CLI',
	'Grok',
	'Oh My Pi',
	'Pi',
	'OpenCode',
	'GitHub Copilot',
	'Cursor',
	'Cline',
	'Amp',
	'Kilo Code',
] as const;

// One of two cards side by side: two sentences over their picture, which runs on past the card's edges.
function Card({
	title,
	lead,
	look,
	children,
}: {
	title: string;
	lead: string;
	look?: 'quiet' | 'cobalt';
	children: ReactNode;
}): ReactElement {
	return (
		<article className={styles['card']} data-look={look}>
			<h3 className={styles['cardTitle']}>{title}</h3>
			<p className={styles['cardLead']}>{lead}</p>
			<div className={styles['picture']}>{children}</div>
		</article>
	);
}

// Under the demo, one thought at a time, each a sentence and a picture, in the order a visitor asks:
// which Agents it runs; what it changes for someone who has many of them open; how far one prompt
// goes; where the Agents are once the window is closed; then other computers and reviewing the changes.
export function Features(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['features']}>
			<section className={styles['section']}>
				<SectionHead title={t(messages.agentsTitle)} lead={t(messages.agentsLead)} />
				<ul className={styles['agents']}>
					{AGENTS.map((name) => {
						const mark = AGENT_MARK_DRAWINGS.get(name);
						return (
							<li className={styles['agent']} key={name}>
								{mark === undefined ? null : <AgentMark drawing={mark} large />}
								{name}
							</li>
						);
					})}
				</ul>
			</section>
			<section className={styles['cards']} aria-label={t(messages.compareLabel)}>
				<Card
					title={t(messages.compareTerminals)}
					lead={t(messages.compareTerminalsLead)}
					look='quiet'
				>
					<TerminalPile label={t(messages.compareTerminalsPicture)} />
				</Card>
				<Card
					title={t(messages.compareOrchbee)}
					lead={t(messages.compareOrchbeeLead)}
					look='cobalt'
				>
					<div className={styles['closer']}>
						<AgentListWindow label={t(messages.compareOrchbeePicture)} />
					</div>
				</Card>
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
			<section className={styles['cards']} aria-label={t(messages.moreLabel)}>
				<Card title={t(messages.reviewTitle)} lead={t(messages.reviewLead)}>
					<div className={styles['review']}>
						<ReviewWindow label={t(messages.reviewPicture)} />
					</div>
				</Card>
				<Card title={t(messages.machinesTitle)} lead={t(messages.machinesLead)}>
					<div className={styles['window']}>
						<MachinesWindow label={t(messages.machinesPicture)} />
					</div>
				</Card>
			</section>
		</div>
	);
}
