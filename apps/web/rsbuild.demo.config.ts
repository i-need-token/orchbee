import { defineConfig, mergeRsbuildConfig } from '@rsbuild/core';

import webConfig from './rsbuild.config';

// The website demo is the renderer's build from its own entry, written to its own folder. Its asset
// paths are relative to the page, so a plain static server serves it from any folder.
export default defineConfig(async (environment) => {
	const base = typeof webConfig === 'function' ? await webConfig(environment) : webConfig;
	return mergeRsbuildConfig(base, {
		output: { assetPrefix: 'auto', distPath: { root: 'dist-demo' } },
		// Beside the renderer's own development server, which holds the checkout's port.
		server: { strictPort: false },
		source: { entry: { index: './src/demo-composition/entry.ts' } },
	});
});
