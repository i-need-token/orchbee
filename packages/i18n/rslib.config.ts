import { defineConfig, type RsbuildPlugin } from '@rslib/core';
import { pluginReact } from '@rsbuild/plugin-react';

import { stripTranslatorDescriptions } from './scripts/strip-translator-descriptions.mjs';

const translatorDescriptionsPlugin: RsbuildPlugin = {
	name: 'orchbee-i18n-translator-descriptions',
	setup(api) {
		api.transform(
			{ order: 'pre', test: /[\\/]src[\\/]descriptors[\\/][^\\/]+\.ts$/u },
			({ code, resourcePath }) => stripTranslatorDescriptions(code, resourcePath),
		);
	},
};

// A consumer's bundle keeps one entry's code in a single chunk, so each catalog that a page loads only
// for its own language is an entry of its own.
const ADDITIONAL_LOCALES = ['zh-TW', 'ja-JP', 'ko-KR', 'de-DE', 'es-ES', 'fr-FR', 'pt-BR', 'pt-PT'];

export default defineConfig({
	plugins: [pluginReact(), translatorDescriptionsPlugin],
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
			'additional-locales/index': './src/additional-locales/index.ts',
			...Object.fromEntries(
				ADDITIONAL_LOCALES.map((locale) => [
					`locales/${locale}/index`,
					`./src/locales/${locale}/index.ts`,
				]),
			),
		},
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
	},
});
