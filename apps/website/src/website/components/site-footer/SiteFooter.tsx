import { useOrchbeeIntl, websiteShellMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { type RenderedPage, type WebsiteLocale } from '../../pages';
import { useLanguageLinks } from '../../language-link/useLanguageLinks';
import { REPOSITORY_URL } from '../../release';
import { richText } from '../../rich-text';
import styles from './SiteFooter.module.css';

// Where the name comes from, the project links, and the page in every language.
export function SiteFooter({
	locale,
	page,
}: {
	locale: WebsiteLocale;
	page: RenderedPage;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const languages = useLanguageLinks(locale, page);
	return (
		<footer className={styles['footer']}>
			<div className={styles['foot']}>
				<p className={styles['name']}>{t(messages.footerName, richText)}</p>
				<nav className={styles['links']} aria-label={t(messages.footerNavigation)}>
					<a className={styles['link']} href={REPOSITORY_URL} target='_blank' rel='noreferrer'>
						GitHub ↗
					</a>
					<a
						className={styles['link']}
						href={`${REPOSITORY_URL}/releases`}
						target='_blank'
						rel='noreferrer'
					>
						{t(messages.footerReleases)}
					</a>
					<a
						className={styles['link']}
						href={`${REPOSITORY_URL}/blob/main/LICENSE`}
						target='_blank'
						rel='noreferrer'
					>
						{t(messages.footerLicense)}
					</a>
				</nav>
				<nav className={styles['languages']} aria-label={t(messages.languages)}>
					{languages.map((language) => (
						<a
							className={styles['link']}
							href={language.href}
							hrefLang={language.locale}
							lang={language.locale}
							aria-current={language.current ? 'true' : undefined}
							data-language-link=''
							key={language.locale}
						>
							{language.name}
						</a>
					))}
				</nav>
			</div>
		</footer>
	);
}
