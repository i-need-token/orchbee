import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, type RequestHandler } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginSourceBuild } from '@rsbuild/plugin-source-build';

// The website demo is a page of its own at /demo/, and the pages take fonts from it. The build copies
// the demo's own build there (scripts/generate-pages.mjs); development serves it from where
// `pnpm web:demo:build` writes it.
const DEMO_BUILD = fileURLToPath(new URL('../web/dist-demo/', import.meta.url));
const DEMO_TYPES: Readonly<Record<string, string>> = {
	'.css': 'text/css; charset=utf-8',
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.ttf': 'font/ttf',
	'.txt': 'text/plain; charset=utf-8',
	'.wasm': 'application/wasm',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
};

const serveDemoBuild: RequestHandler = (request, response, next) => {
	const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
	if (!pathname.startsWith('/demo/')) {
		next();
		return;
	}
	const file = path.join(
		DEMO_BUILD,
		decodeURIComponent(pathname.slice('/demo/'.length)) || 'index.html',
	);
	const found =
		file.startsWith(DEMO_BUILD) && (statSync(file, { throwIfNoEntry: false })?.isFile() ?? false);
	if (!found) {
		response.statusCode = 404;
		response.setHeader('Content-Type', 'text/plain; charset=utf-8');
		response.end('No demo build here: run `pnpm web:demo:build`.\n');
		return;
	}
	response.setHeader('Content-Type', DEMO_TYPES[path.extname(file)] ?? 'application/octet-stream');
	createReadStream(file).pipe(response);
};

export default defineConfig(({ command }) => ({
	...(command === 'dev'
		? { tools: { rspack: { resolve: { conditionNames: ['@orchbee/source', '...'] } } } }
		: {}),
	plugins: [
		pluginReact(),
		...(command === 'dev' ? [pluginSourceBuild({ sourceField: '@orchbee/source' })] : []),
	],
	output: { cssModules: { localIdentName: 'ob-[name]-[local]-[hash:base64:5]' } },
	environments: {
		web: {
			source: { entry: { index: './src/composition/entry.tsx' } },
			html: {
				title: 'Orchbee',
				scriptLoading: 'blocking',
				inject: 'head',
				meta: { viewport: 'width=device-width, initial-scale=1', 'color-scheme': 'dark' },
			},
			output: {
				distPath: { root: 'dist' },
				// The Content Security Policy loads fonts only from the site, so none may be inlined.
				dataUriLimit: { font: 0 },
				// Brand files are published as they are; public/ adds the Cloudflare headers file.
				copy: [
					{ from: '../../resources/icon.svg', to: 'icon.svg' },
					{ from: '../../resources/brand/ico/favicon.ico', to: 'favicon.ico' },
					{
						from: '../../resources/brand/png/square/orchbee-icon-square-180.png',
						to: 'apple-touch-icon.png',
					},
					{ from: '../../resources/brand/social/orchbee-og-1200x630-dark.png', to: 'og.png' },
				],
			},
		},
		...(command === 'build'
			? {
					prerender: {
						source: { entry: { render: './src/index.ts' } },
						output: {
							target: 'node',
							distPath: { root: 'dist/.prerender' },
							module: true,
							filename: { js: '[name].mjs' },
							minify: false,
						},
						tools: { rspack: { output: { library: { type: 'module' } } } },
					},
				}
			: {}),
	},
	dev: { setupMiddlewares: (middlewares) => middlewares.unshift(serveDemoBuild) },
	server: {
		host: '127.0.0.1',
		port: 3100,
		strictPort: true,
		htmlFallback: command === 'dev' ? 'index' : false,
	},
}));
