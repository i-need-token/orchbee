import {
	type MessageDescriptor,
	useOrchbeeIntl,
	websiteHomeMessages as messages,
} from '@orchbee/i18n';
import { orchbeeTerminalColorTheme } from '@orchbee/terminal';
import type { ReactElement, ReactNode } from 'react';

import { Codicon, type CodiconName } from '../../../codicon/Codicon';
import { terminalThemeData } from '../../../terminal-text/terminalThemeData';
import { MachinesWindow } from './components/machines-window/MachinesWindow';
import { OrchestrationWindow } from './components/orchestration-window/OrchestrationWindow';
import { ReviewWindow } from './components/review-window/ReviewWindow';
import { SearchWindow } from './components/search-window/SearchWindow';
import { SessionWindows } from './components/session-windows/SessionWindows';
import { SubAgentsWindow } from './components/sub-agents-window/SubAgentsWindow';
import styles from './Features.module.css';

// A row's lead, in bold before its short line.
const bold = (chunks: readonly ReactNode[]): ReactNode => <strong>{chunks}</strong>;

// The drawn terminals take the product's light look, as the page around them does.
const LIGHT = terminalThemeData(orchbeeTerminalColorTheme('light'));

// The small cells, each an icon and its sentence.
const CELLS = [
	{ icon: 'bell', words: messages.featuresStates },
	{ icon: 'pulse', words: messages.featuresBackground },
	{ icon: 'terminal', words: messages.featuresAgents },
] as const satisfies readonly { icon: CodiconName; words: MessageDescriptor }[];

// Under the story, what Orchbee does, the most important first. Six wide rows, each a bold
// sentence and a short line beside flat fields of color, its words on alternate sides: Agents
// orchestrating each other, on the story's own cobalt; sub-Agents in child terminals and in the
// Sidebar, on aqua; one Session in the desktop app, the terminal interface and the command line,
// each window on a sand panel of its own; the computers a Session reaches over SSH, on rose;
// reviewing changes in the desktop app, on grey-green; and Search, which puts the Agents waiting
// for the person first, on lilac. Each window is drawn at its real size and stands clear of its
// field's top and left edges, so its frame shows; the field cuts it off on the right or at the
// bottom. The sub-Agent, machine and Search windows stand clear of the bottom edge as well, as tall
// as the field leaves them, so their bottom edge shows. Then three small cells, each one icon and
// one sentence. The drawn terminals carry the light terminal theme, which the page's script
// applies.
export function Features(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['features']} aria-label={t(messages.featuresLabel)}>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresOrchestration, { b: bold })}</p>
				<div className={styles['field']} data-field='cobalt'>
					<div className={styles['orchestration']}>
						<OrchestrationWindow label={t(messages.featuresOrchestrationWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresSubAgents, { b: bold })}</p>
				<div className={styles['field']} data-field='aqua'>
					<div className={styles['band']}>
						<SubAgentsWindow label={t(messages.featuresSubAgentsWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresSession, { b: bold })}</p>
				<div className={styles['panels']}>
					<SessionWindows label={t(messages.featuresSessionWindow)} theme={LIGHT} />
				</div>
			</article>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresMachines, { b: bold })}</p>
				<div className={styles['field']} data-field='rose'>
					<div className={styles['band']}>
						<MachinesWindow label={t(messages.featuresMachinesWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresReview, { b: bold })}</p>
				<div className={styles['field']} data-field='sage'>
					<div className={styles['review']}>
						<ReviewWindow label={t(messages.featuresReviewWindow)} />
					</div>
				</div>
			</article>
			<article className={styles['row']} data-feature=''>
				<p className={styles['words']}>{t(messages.featuresSearch, { b: bold })}</p>
				<div className={styles['field']} data-field='lilac'>
					<div className={styles['search']}>
						<SearchWindow label={t(messages.featuresSearchWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<ul className={styles['cells']}>
				{CELLS.map((cell) => (
					<li className={styles['cell']} key={cell.icon}>
						<Codicon name={cell.icon} size='large' />
						<p>{t(cell.words)}</p>
					</li>
				))}
			</ul>
		</section>
	);
}
