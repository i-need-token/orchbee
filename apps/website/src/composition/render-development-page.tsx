import { OrchbeeI18nProvider, registerOrchbeeCatalogs } from '@orchbee/i18n';
import { additionalOrchbeeCatalogs } from '@orchbee/i18n/additional-locales';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { localeAtPath, pageAtPath, pageTheme, release, Website } from '../website';

// The development server serves one empty document for every address, so the page for the
// address is rendered here, in place of the build's static rendering.
export function renderDevelopmentPage(): void {
	registerOrchbeeCatalogs(additionalOrchbeeCatalogs);
	const root = document.getElementById('root');
	if (root === null) throw new Error('The website mount point is missing.');
	const { pathname } = window.location;
	const found = pageAtPath(pathname);
	const locale = found?.locale ?? localeAtPath(pathname);
	const page = found?.page ?? 'not-found';
	const theme = pageTheme(page);
	document.documentElement.lang = locale;
	document.documentElement.dataset['theme'] = theme;
	document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
	flushSync(() =>
		createRoot(root).render(
			<OrchbeeI18nProvider locale={locale}>
				<Website locale={locale} page={page} release={release} />
			</OrchbeeI18nProvider>,
		),
	);
}
