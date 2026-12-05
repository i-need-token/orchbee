import { defineConfig, mergeRsbuildConfig } from '@rsbuild/core';

import webConfig from './rsbuild.config';

// The website demo is the renderer's build from its own entry, written to its own folder. Its asset
// paths are relative to the page, so a plain static server serves it from any folder. The build
// loads nothing but its own files: the demo reaches no network and shows no picture from the web.
export default defineConfig(async (environment) => {
	const base = typeof webConfig === 'function' ? await webConfig(environment) : webConfig;
	return mergeRsbuildConfig(base, {
		...(environment.command === 'build'
			? {
					html: {
						meta: {
							'content-security-policy': {
								content:
									"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
								'http-equiv': 'Content-Security-Policy',
							},
						},
					},
				}
			: {}),
		output: { assetPrefix: 'auto', distPath: { root: 'dist-demo' } },
		// Beside the renderer's own development server, which holds the checkout's port.
		server: { strictPort: false },
		source: { entry: { index: './src/demo-composition/entry.ts' } },
	});
});
