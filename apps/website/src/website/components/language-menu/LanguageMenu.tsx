import { useOrchbeeIntl, websiteShellMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { useLanguageLinks } from '../../language-link/useLanguageLinks';
import type { RenderedPage, WebsiteLocale } from '../../pages';
import { Icon } from '../icon/Icon';
import styles from './LanguageMenu.module.css';

// The button of a page's bar that names the page's language, which a phone draws as its icon alone, and
// opens the links to the page in every language. The browser opens and closes it without script;
// `activateLanguageMenu` also closes it as a menu does.
export function LanguageMenu({
	locale,
	page,
}: {
	locale: WebsiteLocale;
	page: RenderedPage;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const languages = useLanguageLinks(locale, page);
	const current = languages.find((language) => language.current)?.name;
	return (
		<details className={styles['menu']} data-language-menu=''>
			<summary
				className={styles['button']}
				aria-label={t(messages.language, { language: current })}
			>
				<Icon name='globe' />
				<span className={styles['name']}>{current}</span>
				<span className={styles['chevron']}>
					<Icon name='chevron' />
				</span>
			</summary>
			<ul className={styles['list']}>
				{languages.map((language) => (
					<li key={language.locale}>
						<a
							className={styles['link']}
							href={language.href}
							hrefLang={language.locale}
							lang={language.locale}
							aria-current={language.current ? 'true' : undefined}
							data-language-link=''
						>
							{language.name}
						</a>
					</li>
				))}
			</ul>
		</details>
	);
}
