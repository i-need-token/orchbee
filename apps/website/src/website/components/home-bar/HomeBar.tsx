import type { OrchbeeLocale } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { useLanguageLink } from '../../language-link/useLanguageLink';
import { pagePath, type RenderedPage } from '../../pages';
import { BrandMark } from '../brand-mark/BrandMark';
import styles from './HomeBar.module.css';

// The home page's bar: the mark, and the link to the page in the other language. It lines up with
// the demo window below the head.
export function HomeBar({
	locale,
	page,
}: {
	locale: OrchbeeLocale;
	page: RenderedPage;
}): ReactElement {
	const language = useLanguageLink(locale, page);
	return (
		<header className={styles['header']}>
			<div className={styles['bar']}>
				<BrandMark href={pagePath('home', locale)} />
				<a
					className={styles['language']}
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
