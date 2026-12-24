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
import { Icon } from '../../../icon/Icon';
import { StarLink } from '../../../star-link/StarLink';
import styles from './Hero.module.css';

// The line of facts, by the platforms besides Windows the release offers.
const FACTS = {
	windows: messages.facts,
	macos: messages.factsMacos,
	linux: messages.factsLinux,
	all: messages.factsAll,
} as const satisfies Record<OfferedPlatforms, unknown>;

// The head of the home page: the slogan, a sentence that says what Orchbee is, the Download button that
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
				<h1 className={styles['slogan']}>{t(messages.title)}</h1>
				<p className={styles['lead']}>{t(messages.lead)}</p>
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
