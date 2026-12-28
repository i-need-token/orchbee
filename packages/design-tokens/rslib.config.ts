import { defineConfig } from '@rslib/core';

const codeEntries = {
	'accent-color/index': './src/accent-color/index.ts',
	'color-math/index': './src/color-math/index.ts',
};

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
			source: { entry: codeEntries },
		},
		{ format: 'cjs', syntax: 'es2022', source: { entry: codeEntries } },
		{
			format: 'esm',
			syntax: 'es2022',
			source: {
				entry: {
					'tailwind-compat': './src/tailwind-compat.css',
					tokens: './src/tokens.css',
				},
			},
		},
	],
	source: {
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
	},
});
