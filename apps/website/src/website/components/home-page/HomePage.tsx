import type { ReactElement } from 'react';

import type { Release } from '../../release';
import { Demo } from './components/demo/Demo';
import { Features } from './components/features/Features';
import { Hero } from './components/hero/Hero';
import { Install } from './components/install/Install';
import type { WebsiteLocale } from '../../pages';

// The home page, section by section. Each section is a private component under `components/`.
export function HomePage({
	locale,
	release,
}: {
	locale: WebsiteLocale;
	release: Release;
}): ReactElement {
	return (
		<>
			<Hero locale={locale} release={release} />
			<Demo />
			<Features />
			<Install release={release} />
		</>
	);
}
