import { defineConfig } from 'vitest/config';

import { stripTranslatorDescriptions } from './scripts/strip-translator-descriptions.mjs';

export default defineConfig({
	plugins: [
		{
			// Tests load each descriptor group as the package build ships it.
			name: 'orchbee-i18n-translator-descriptions',
			enforce: 'pre',
			transform(code, id) {
				if (!/[\\/]src[\\/]descriptors[\\/][^\\/]+\.ts$/u.test(id)) return undefined;
				return { code: stripTranslatorDescriptions(code, id), map: null };
			},
		},
	],
	test: {
		include: ['src/**/__tests__/*.unit.test.{ts,tsx}'],
	},
});
