import {
	useOrchbeeIntl,
	websiteHomeMessages as homeMessages,
	websiteShellMessages as shellMessages,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { useLanguageLink } from '../../language-link/useLanguageLink';
import { pagePath, type RenderedPage, type WebsiteLocale } from '../../pages';
import type { Release } from '../../release';
import { BrandMark } from '../brand-mark/BrandMark';
import { Icon } from '../icon/Icon';
import { StarLink } from '../star-link/StarLink';
import styles from './HomeBar.module.css';

// The home page's bar, which stays at the top of the screen: the mark, and at the other end the
// Download button that opens the download dialog (before a release, the way to install), which a phone
// draws as its icon alone, the link to the page in the other language, and the link that asks for a
// star on GitHub. `activateHomeBar` shows the Download button once the head's own has left the screen;
// it comes first, so that its place while it is away shows no gap.
export function HomeBar({
	locale,
	page,
	release,
}: {
	locale: WebsiteLocale;
	page: RenderedPage;
	release: Release;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const language = useLanguageLink(locale, page);
	return (
		<header className={styles['header']} data-site-header=''>
			<div className={styles['column']}>
				<div className={styles['bar']}>
					<BrandMark href={pagePath('home', locale)} />
					<div className={styles['end']}>
						<a
							className={styles['download']}
							href={`${pagePath('home', locale)}#install`}
							data-download-trigger={release.published ? '' : undefined}
						>
							<Icon name='download' />
							<span className={styles['words']}>
								{t(release.published ? shellMessages.navDownload : shellMessages.navInstall)}
							</span>
						</a>
						<a
							className={styles['language']}
							href={language.href}
							hrefLang={language.locale}
							lang={language.locale}
							data-language-link=''
						>
							{language.label}
						</a>
						<StarLink
							label={t(homeMessages.starOnGitHub)}
							short={t(homeMessages.star)}
							size='small'
						/>
					</div>
				</div>
			</div>
		</header>
	);
}
