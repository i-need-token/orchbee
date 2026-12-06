import {
	useOrchbeeIntl,
	websiteHomeMessages as messages,
	websiteShellMessages as shellMessages,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { pagePath } from '../../../../pages';
import {
	BUILD_GUIDE_URL,
	offeredPlatforms,
	type OfferedPlatforms,
	REPOSITORY_URL,
	type Release,
} from '../../../../release';
import { Icon } from '../../../icon/Icon';
import styles from './Hero.module.css';

// The line of facts, by the platforms besides Windows the release offers.
const FACTS = {
	windows: messages.facts,
	macos: messages.factsMacos,
	linux: messages.factsLinux,
	all: messages.factsAll,
} as const satisfies Record<OfferedPlatforms, unknown>;

// The head of the home page: the slogan in two tones, a line each, the lead, the Download button
// that opens the download dialog (before a release, the source build), the GitHub button, and the
// line of facts. It fills the first screen down to the top of the demo, which the story section
// below it draws.
export function Hero({
	locale,
	release,
}: {
	locale: OrchbeeLocale;
	release: Release;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['hero']}>
			<div className={styles['head']}>
				<h1 className={styles['slogan']}>
					{t(messages.title, {
						lead: (chunks: readonly ReactNode[]) => (
							<span className={styles['line']}>{chunks}</span>
						),
						rest: (chunks: readonly ReactNode[]) => (
							<span className={styles['line']} data-rest=''>
								{chunks}
							</span>
						),
					})}
				</h1>
				<p className={styles['lead']}>{t(messages.lead)}</p>
				<div className={styles['actions']}>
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
					<a className={styles['pill']} href={REPOSITORY_URL} target='_blank' rel='noreferrer'>
						<Icon name='github' />
						GitHub
					</a>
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
