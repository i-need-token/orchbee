import { describe, expect, it } from 'vitest';

import { WEBSITE_LOCALES, WEBSITE_PAGES } from '../../website';
import { renderPage } from '../prerender';

const PAGES = [...WEBSITE_PAGES, 'not-found'] as const;
const CASES = WEBSITE_LOCALES.flatMap((locale) => PAGES.map((page) => [locale, page] as const));
const DOWNLOADS = 'https://github.com/i-need-token/orchbee/releases/download/v9.9.9-test.1';
const PUBLISHED = {
	published: true,
	version: '9.9.9-test.1',
	downloads: { 'windows-x86_64': `${DOWNLOADS}/test.exe` },
} as const;
const PUBLISHED_MACOS = {
	published: true,
	version: '9.9.9-test.1',
	downloads: {
		'windows-x86_64': `${DOWNLOADS}/test.exe`,
		'macos-aarch64': `${DOWNLOADS}/test-aarch64.dmg`,
		'macos-x86_64': `${DOWNLOADS}/test-x86_64.dmg`,
	},
} as const;
const INSTALL_SCRIPT = 'curl -fsSL https://orchbee.com/install.sh | sh';
const POWERSHELL_INSTALL = 'irm https://orchbee.com/install.ps1 | iex';
const UNPUBLISHED = { published: false } as const;

// Every resource a page loads must come from the site itself.
function loadedAddresses(markup: string): string[] {
	return [...markup.matchAll(/\s(?:src|srcset|poster|data)="([^"]+)"/gu)].flatMap((match) =>
		(match[1] ?? '').split(',').map((candidate) => candidate.trim().split(/\s+/u)[0] ?? ''),
	);
}

describe('localized static website', () => {
	it.each(CASES)('renders the %s %s page without a browser runtime', (locale, page) => {
		for (const release of [PUBLISHED, PUBLISHED_MACOS, UNPUBLISHED]) {
			const { markup } = renderPage(locale, page, release);
			expect(markup.match(/<h1[\s>]/gu)).toHaveLength(1);
			// The Content Security Policy refuses inline styles.
			expect(markup).not.toMatch(/\sstyle=/u);
			expect(markup).not.toContain('<iframe');
			expect(markup).not.toContain('<form');
			for (const address of loadedAddresses(markup)) expect(address).toMatch(/^\/(?!\/)/u);
		}
	});

	it.each(CASES)(
		'offers the repository and a source build before a release (%s %s)',
		(locale, page) => {
			const { markup } = renderPage(locale, page, UNPUBLISHED);
			expect(markup).toContain('href="https://github.com/i-need-token/orchbee"');
			expect(markup).not.toContain('npm install -g orchbee@next');
			expect(markup).not.toContain('/releases/download/');
		},
	);

	it.each(WEBSITE_LOCALES)(
		'offers the installer, the PowerShell command and the npm package after a release (%s)',
		(locale) => {
			const { markup } = renderPage(locale, 'home', PUBLISHED);
			expect(markup).toContain(`href="${PUBLISHED.downloads['windows-x86_64']}"`);
			expect(markup).toContain(POWERSHELL_INSTALL);
			expect(markup).toContain('npm install -g orchbee@next');
			expect(markup).toContain(PUBLISHED.version);
			expect(markup).not.toContain('pnpm desktop');
		},
	);

	// Nothing unshipped appears: macOS is offered only by a release that published a macOS row.
	it.each(PAGES.flatMap((page) => WEBSITE_LOCALES.map((locale) => [locale, page] as const)))(
		'offers macOS only with a macOS download (%s %s)',
		(locale, page) => {
			const { markup } = renderPage(locale, page, PUBLISHED);
			expect(markup).not.toContain('.dmg');
			expect(markup).not.toContain('install.sh');
		},
	);

	it.each(WEBSITE_LOCALES)(
		'offers the disk images and the install script with them (%s)',
		(locale) => {
			const { markup } = renderPage(locale, 'home', PUBLISHED_MACOS);
			for (const url of Object.values(PUBLISHED_MACOS.downloads))
				expect(markup).toContain(`href="${url}"`);
			expect(markup).toContain(INSTALL_SCRIPT);
		},
	);

	it.each(WEBSITE_PAGES)('gives the %s page a canonical address in each language', (page) => {
		const languages = WEBSITE_LOCALES.map((locale) => renderPage(locale, page));
		const alternates = languages.map(({ canonical, language }) => ({ language, href: canonical }));
		const [english, ...others] = languages;
		expect(english?.canonical).toMatch(/^https:\/\/orchbee\.com\//u);
		for (const { canonical, language } of others)
			expect(canonical).toBe(english?.canonical?.replace('.com/', `.com/${language}/`));
		for (const metadata of languages) expect(metadata.alternates).toEqual(alternates);
		// A locale whose catalog is missing or not registered would repeat the English page.
		expect(new Set(languages.map(({ title }) => title)).size).toBe(languages.length);
		expect(new Set(languages.map(({ description }) => description)).size).toBe(languages.length);
	});

	it.each(WEBSITE_LOCALES)(
		'renders a %s not-found page that leads home and is not indexed',
		(locale) => {
			const page = renderPage(locale, 'not-found');
			expect(page.markup).toContain(`href="${locale === 'en-US' ? '/' : `/${locale}/`}"`);
			expect(page.canonical).toBeUndefined();
			expect(page.title).not.toEqual(renderPage(locale, 'home').title);
		},
	);
});
