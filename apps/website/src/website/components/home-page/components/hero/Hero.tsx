import {
	useOrchbeeIntl,
	websiteHomeMessages as messages,
	websiteShellMessages as shellMessages,
} from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { pagePath, type WebsiteLocale } from '../../../../pages';
import {
	BUILD_GUIDE_URL,
	offeredPlatforms,
	type OfferedPlatforms,
	REPOSITORY_URL,
	type Release,
} from '../../../../release';
import { AgentMark } from '../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../agent-mark/agent-mark-drawings';
import { Icon } from '../../../icon/Icon';
import { Phrases } from '../../../phrases/Phrases';
import { StarLink } from '../../../star-link/StarLink';
import styles from './Hero.module.css';

// The line of facts, by the platforms besides Windows the release offers.
const FACTS = {
	windows: messages.facts,
	macos: messages.factsMacos,
	linux: messages.factsLinux,
	all: messages.factsAll,
} as const satisfies Record<OfferedPlatforms, unknown>;

// The Agents behind the number in the sentence under the slogan, whose marks take turns before it.
const OTHERS = ['Grok', 'OpenCode', 'Cursor', 'GitHub Copilot', 'Pi', 'Amp'] as const;

/** An Agent's name in a sentence, after its mark. */
function named(agent: string): (chunks: readonly ReactNode[]) => ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent);
	return function NamedAgent(chunks) {
		return (
			<span className={styles['agent']}>
				{mark === undefined ? null : <AgentMark drawing={mark} size='word' />}
				{chunks}
			</span>
		);
	};
}

/** The number of the other Agents, after a mark that changes from one of them to the next. */
function others(chunks: readonly ReactNode[]): ReactElement {
	return (
		<span className={styles['agent']}>
			<span className={styles['turns']}>
				{OTHERS.map((agent) => {
					const mark = AGENT_MARK_DRAWINGS.get(agent);
					return mark === undefined ? null : <AgentMark key={agent} drawing={mark} size='word' />;
				})}
			</span>
			{chunks}
		</span>
	);
}

// The head of the home page: the slogan, a sentence that names the Agents, the Download button that
// opens the download dialog (before a release, the source build), the link that asks for a star on
// GitHub, and the line of facts. It stays low, so the demo under it shows on the first screen.
export function Hero({
	locale,
	release,
}: {
	locale: WebsiteLocale;
	release: Release;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['hero']}>
			<div className={styles['head']}>
				<h1 className={styles['slogan']}>
					{t(messages.title, {
						lead: (chunks: readonly ReactNode[]) => (
							<span>
								<Phrases>{chunks}</Phrases>
							</span>
						),
						rest: (chunks: readonly ReactNode[]) => (
							<span className={styles['rest']}>
								<Phrases>{chunks}</Phrases>
							</span>
						),
					})}
				</h1>
				<p className={styles['lead']}>
					<Phrases>
						{t(messages.lead, {
							claude: named('Claude Code'),
							codex: named('Codex'),
							agy: named('Antigravity CLI'),
							more: others,
						})}
					</Phrases>
				</p>
				<div className={styles['actions']} data-head-actions=''>
					{release.published ? (
						<a
							className={styles['pill']}
							href={`${pagePath('home', locale)}#install`}
							data-primary=''
							data-download-trigger=''
						>
							<Icon name='download' />
							{t(shellMessages.navDownload)}
						</a>
					) : (
						<a className={styles['pill']} href={BUILD_GUIDE_URL} data-primary=''>
							{t(shellMessages.getSource)}
						</a>
					)}
					<StarLink label={t(messages.starOnGitHub)} />
					<p className={styles['facts']}>
						{t(FACTS[offeredPlatforms(release)], {
							repo: (chunks: readonly ReactNode[]) => (
								<a
									className={styles['repo']}
									href={REPOSITORY_URL}
									target='_blank'
									rel='noreferrer'
								>
									{chunks}
								</a>
							),
						})}
					</p>
				</div>
			</div>
		</section>
	);
}
