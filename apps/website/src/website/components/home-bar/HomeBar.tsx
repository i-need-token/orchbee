import {
	useOrchbeeIntl,
	websiteHomeMessages as homeMessages,
	websiteShellMessages as shellMessages,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { useLanguageLink } from '../../language-link/useLanguageLink';
import { pagePath, type RenderedPage } from '../../pages';
import type { Release } from '../../release';
import { BrandMark } from '../brand-mark/BrandMark';
import { Icon } from '../icon/Icon';
import { StarLink } from '../star-link/StarLink';
import styles from './HomeBar.module.css';

// The home page's bar, which stays at the top of the screen: the mark, and at the other end the link
// to the page in the other language, the link that asks for a star on GitHub, and the Download button
// that opens the download dialog (before a release, the way to install), which a phone draws as its
// icon alone. It lines up with the demo window below the head.
export function HomeBar({
	locale,
	page,
	release,
}: {
	locale: OrchbeeLocale;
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
					</div>
				</div>
			</div>
		</header>
	);
}
