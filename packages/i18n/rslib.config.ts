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
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
	},
});
