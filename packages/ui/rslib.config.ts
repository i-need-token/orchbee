import { defineConfig } from '@rslib/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';

// A consumer's bundle keeps one entry's code, with every export any of its chunks uses, in a single
// chunk, so the file icons and the symbols are entries of their own that only the code drawing them
// loads.
const codeEntries = {
	'components/index': './src/components/index.ts',
	'file-icon/index': './src/file-icon/index.ts',
	'product-icon-drawings/index': './src/product-icon-drawings/index.ts',
	'symbol-icon/index': './src/symbol-icon/index.ts',
};

export default defineConfig({
	plugins: [pluginReact(), pluginTailwindcss()],
	lib: [
		{
			format: 'esm',
			syntax: 'es2022',
			dts: {
				alias: {
					'#components/*': './src/components/*',
					'#hooks/*': './src/hooks/*',
					'#lib': './src/lib/index.ts',
					'#lib/*': './src/lib/*',
				},
			},
			redirect: {
				dts: {
					extension: true,
				},
			},
			// The style entry shares its CSS Modules with the code entries, and this output would move
			// them into a chunk the code entries load through a runtime chunk, so it leaves the
			// stylesheet to the unsplit output below.
			source: { entry: codeEntries },
		},
		// Writes `dist/styles.css`, which `./styles.css` names, with every module the style entry imports.
		{
			format: 'cjs',
			syntax: 'es2022',
			source: { entry: { ...codeEntries, styles: './src/styles.ts' } },
		},
	],
	source: {
		tsconfigPath: './tsconfig.build.json',
	},
	output: {
		target: 'web',
		sourceMap: true,
		cssModules: {
			localIdentName: 'ob-[local]-[hash:base64:5]',
		},
	},
});
