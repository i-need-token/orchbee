import {
	useOrchbeeIntl,
	websiteShellMessages as messages,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { pagePath, type RenderedPage } from '../../pages';
import { useLanguageLink } from '../../language-link/useLanguageLink';
import { REPOSITORY_URL, type Release } from '../../release';
import { BrandMark } from '../brand-mark/BrandMark';
import { LinkButton } from '../link-button/LinkButton';
import styles from './SiteHeader.module.css';

// The sticky bar of a page other than home. At narrow widths its links move into a sheet that the
// menu button, shown by activation, opens.
export function SiteHeader({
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
			<a className={styles['skip']} href='#main'>
				{t(messages.skip)}
			</a>
			<div className={styles['bar']}>
				<BrandMark href={pagePath('home', locale)} />
				<div className={styles['end']}>
					<a className={styles['wide']} href={REPOSITORY_URL} target='_blank' rel='noreferrer'>
						GitHub ↗
					</a>
					<a
						className={styles['wide']}
						href={language.href}
						hrefLang={language.locale}
						lang={language.locale}
						data-language-link=''
					>
						{language.label}
					</a>
					<span className={styles['download']}>
						<LinkButton
							href={`${pagePath('home', locale)}#install`}
							size='small'
							downloadTrigger={release.published}
						>
							{t(release.published ? messages.navDownload : messages.navInstall)}
						</LinkButton>
					</span>
					<button
						className={styles['menu']}
						type='button'
						aria-label={t(messages.menu)}
						aria-expanded='false'
						aria-controls='site-menu'
						data-site-menu=''
						hidden
					>
						<i className={styles['bars']} />
					</button>
				</div>
			</div>
			<div className={styles['sheet']} id='site-menu'>
				<a className={styles['item']} href={REPOSITORY_URL} target='_blank' rel='noreferrer'>
					<span>GitHub</span>
					<span className={styles['path']}>↗</span>
				</a>
				<a
					className={styles['item']}
					href={language.href}
					hrefLang={language.locale}
					lang={language.locale}
					data-language-link=''
				>
					{language.label}
				</a>
			</div>
		</header>
	);
}
