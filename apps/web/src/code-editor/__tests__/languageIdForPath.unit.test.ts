import { describe, expect, it } from 'vitest';

import { languageIdForPath } from '../languageIdForPath';

const DECLARED = [
	{ extensions: ['.json'], id: 'json' },
	{ extensions: ['.jsonc'], filenames: ['tsconfig.json'], id: 'jsonc' },
	{ extensions: ['.map'], id: 'map' },
	{ extensions: ['.js.map'], id: 'json-map' },
	{ extensions: ['.json'], id: 'later-json' },
	{ firstLine: '^#!.*node', id: 'script' },
	{ firstLine: '<svg', id: 'markup' },
	{ firstLine: '^#!.*ts-node', id: 'later-script' },
];

describe('languageIdForPath', () => {
	it('prefers an exact name, then the longest extension, then the language declared last', () => {
		expect(languageIdForPath(DECLARED, 'C:\\project\\TSConfig.JSON', '')).toBe('jsonc');
		expect(languageIdForPath(DECLARED, '/project/out/app.js.map', '')).toBe('json-map');
		expect(languageIdForPath(DECLARED, '/project/package.json', '')).toBe('later-json');
		expect(languageIdForPath(DECLARED, '/project/Makefile', '')).toBe('plaintext');
	});

	it('goes by the start of the first line of a file no name claims', () => {
		const script = '#!/usr/bin/env node\r\nconsole.log();';
		expect(languageIdForPath(DECLARED, '/project/run', script)).toBe('script');
		expect(languageIdForPath(DECLARED, '/project/run', script.replace('node', 'ts-node'))).toBe(
			'later-script',
		);
		expect(languageIdForPath(DECLARED, '/project/package.json', script)).toBe('later-json');
		expect(languageIdForPath(DECLARED, '/project/picture', '<svg>')).toBe('markup');
		expect(languageIdForPath(DECLARED, '/project/picture', ' <svg>')).toBe('plaintext');
		expect(languageIdForPath(DECLARED, '/project/run', `\n${script}`)).toBe('plaintext');
	});
});
