import type { OrchbeeLocale } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import type { Release } from '../../release';
import { Features } from './components/features/Features';
import { Hero } from './components/hero/Hero';
import { Install } from './components/install/Install';
import { PalettePreview } from './components/palette-preview/PalettePreview';
import { Story } from './components/story/Story';

// The home page, section by section. Each section is a private component under `components/`.
export function HomePage({
	locale,
	release,
}: {
	locale: OrchbeeLocale;
	release: Release;
}): ReactElement {
	return (
		<>
			<Hero locale={locale} release={release} />
			<Story locale={locale} />
			<Features />
			<Install release={release} />
			<PalettePreview />
		</>
	);
}
