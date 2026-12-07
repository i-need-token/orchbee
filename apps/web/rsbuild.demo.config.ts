import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, mergeRsbuildConfig, rspack } from '@rsbuild/core';

import webConfig from './rsbuild.config';

// The terminal interface's browser module, which `crates/tui/scripts/build-module.mjs` writes to
// `web-tui` in Cargo's target directory: CARGO_TARGET_DIR's where it is set, the workspace's own
// otherwise. The demo's scripts build it first.
const WEB_TUI_MODULE = path.join(
	process.env['CARGO_TARGET_DIR'] === undefined
		? fileURLToPath(new URL('../../target/', import.meta.url))
		: path.resolve(process.env['CARGO_TARGET_DIR']),
	'web-tui',
	'web_tui.js',
);

// The website demo is the renderer's build from its own entry, written to its own folder. Its asset
// paths are relative to the page, so a plain static server serves it from any folder. The build
// loads nothing but its own files: the demo reaches no network and shows no picture from the web.
// It fetches one file itself, the terminal interface's WebAssembly module, which the page compiles.
// The faces that stand in for a Mac's fonts keep their names in its `fonts` folder, where the
// website's own pages take them from too, so a visitor fetches each once.
export default defineConfig(async (environment) => {
	const base = typeof webConfig === 'function' ? await webConfig(environment) : webConfig;
	return mergeRsbuildConfig(base, {
		...(environment.command === 'build'
			? {
					html: {
						meta: {
							'content-security-policy': {
								content:
									"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
								'http-equiv': 'Content-Security-Policy',
							},
						},
					},
				}
			: {}),
		output: {
			assetPrefix: 'auto',
			copy: [{ from: './src/demo-composition/fonts', to: 'fonts' }],
			distPath: { root: 'dist-demo' },
		},
		// Beside the renderer's own development server, which holds the checkout's port.
		server: { strictPort: false },
		source: { entry: { index: './src/demo-composition/entry.ts' } },
		// The module's name becomes the build's output before anything resolves it, so the type
		// declarations the application's TypeScript configuration maps it to never take its place.
		tools: {
			rspack: {
				plugins: [new rspack.NormalModuleReplacementPlugin(/^@orchbee\/web-tui$/, WEB_TUI_MODULE)],
			},
		},
	});
});
