import { readdirSync } from 'node:fs';

import { defineConfig } from '@rslib/core';

// A window loads one language's words, and a consumer's bundle keeps one entry's code in a single
// chunk, so each language is an entry of its own.
const words = readdirSync('./src')
	.filter((file) => file.startsWith('words-'))
	.map((file) => file.replace(/\.ts$/u, ''));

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
		{ format: 'cjs', syntax: 'es2022' },
	],
	source: {
		entry: {
			index: './src/index.ts',
			versions: './src/versions.ts',
			...Object.fromEntries(words.map((name) => [name, `./src/${name}.ts`])),
		},
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
	},
	tools: {
		rspack: {
			// The versions' files are read into this build, so `import.meta.webpackContext` ends here
			// instead of reaching a consumer.
			module: { parser: { javascript: { importMeta: true } } },
		},
	},
});
