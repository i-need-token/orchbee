import { defineConfig, type RsbuildPlugin } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginSourceBuild } from '@rsbuild/plugin-source-build';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';

import { developmentServerPorts } from '../../scripts/development-server-ports.mjs';

// Monaco's codicon stylesheet declares its font under the family `codicon` and sizes every element
// named for a codicon on the page. Only Monaco's own widgets draw Codicons, so the font is renamed
// and the rule limited to the roots Monaco themes: nothing outside them takes Monaco's font or its
// sizes, whatever it is named.
const MONACO_CODICON_REWRITES = [
	['font-family: "codicon";', 'font-family: "monaco-codicon";'],
	[
		".codicon[class*='codicon-'] {",
		":where(.monaco-editor, .monaco-diff-editor, .monaco-component) .codicon[class*='codicon-'] {",
	],
	['16px/1 codicon;', '16px/1 monaco-codicon;'],
] as const;

const monacoCodiconPlugin: RsbuildPlugin = {
	name: 'orchbee-web-monaco-codicon',
	setup(api) {
		api.transform(
			{
				order: 'pre',
				test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]base[\\/]browser[\\/]ui[\\/]codicons[\\/]codicon[\\/]codicon\.css$/u,
			},
			({ code }) =>
				MONACO_CODICON_REWRITES.reduce((rewritten, [from, to]) => {
					if (rewritten.split(from).length !== 2) {
						throw new Error(`Monaco's codicon stylesheet no longer has exactly one ${from}`);
					}
					return rewritten.replace(from, to);
				}, code),
		);
	},
};

export default defineConfig(({ command }) => ({
	// Without hot updates a chunk compiled on its first import reaches the page only by a reload, so
	// every chunk compiles up front and only a source change reloads the renderer.
	...(command === 'dev' ? { dev: { hmr: false, lazyCompilation: false, liveReload: true } } : {}),
	plugins: [
		pluginReact(),
		monacoCodiconPlugin,
		...(command === 'dev'
			? [pluginTailwindcss(), pluginSourceBuild({ sourceField: '@orchbee/source' })]
			: []),
	],
	source: {
		entry: {
			index: './src/composition/entry.ts',
			// Pages only the development server serves: Agent records on this computer as
			// conversations, for working on the conversation view, and one terminal in a Panel and in
			// terminal islands at once, for working on the island.
			...(command === 'dev'
				? {
						'agent-conversations': './src/agent-conversation-preview/entry.ts',
						'terminal-island': './src/terminal-island-preview/entry.ts',
					}
				: {}),
		},
	},
	html: {
		meta: {
			charset: { charset: 'utf-8' },
			// The page loads images from the web for the Markdown preview alone, and only over https. It
			// plays videos and frames PDF files from addresses it makes itself, and frames the HTML
			// preview's own page, whose policy says what a previewed page may load.
			'content-security-policy': {
				content:
					command === 'dev'
						? "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; media-src blob:; frame-src 'self' blob:; connect-src 'self' ws: http:"
						: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; media-src blob:; frame-src 'self' blob:; connect-src 'self' ws:",
				'http-equiv': 'Content-Security-Policy',
			},
			viewport:
				'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content',
		},
		// What the TUI shows when no title policy names it; a Server-backed window is renamed once listening.
		title: 'Orchbee',
	},
	server: {
		host: '127.0.0.1',
		// Derived from the checkout, so two checkouts serve their renderers side by side.
		port: developmentServerPorts().web,
		strictPort: true,
	},
}));
