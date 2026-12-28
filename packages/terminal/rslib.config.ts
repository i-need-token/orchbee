import { defineConfig } from '@rslib/core';

export default defineConfig({
	lib: [
		{
			format: 'esm',
			syntax: 'es2022',
			dts: true,
			redirect: {
				dts: {
					extension: true,
				},
			},
		},
		{
			format: 'cjs',
			syntax: 'es2022',
		},
	],
	source: {
		entry: {
			index: './src/index.ts',
			'color-themes/index': './src/color-themes/index.ts',
			'dropped-paths/index': './src/dropped-paths/index.ts',
			'projected-search-worker': './src/search/projected-search-worker.ts',
		},
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
	},
});
