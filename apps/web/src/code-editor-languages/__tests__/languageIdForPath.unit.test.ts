import { describe, expect, it } from 'vitest';

import { languageIdForPath } from '../languageIdForPath';

/** What a language beyond VS Code's claims, some of which VS Code's languages claim too. */
const DECLARED = [
	{ extensions: ['.kt', '.ts'], id: 'kotlin' },
	{ filenames: ['.gitattributes', 'config'], id: 'ini' },
	{ extensions: ['.x'], id: 'earlier' },
	{ extensions: ['.x', '.y.x'], firstLine: '@later', id: 'later' },
];

function languageOf(path: string, text = ''): string {
	return languageIdForPath(DECLARED, path, text);
}

describe('languageIdForPath', () => {
	it('prefers a name in any case, then the longest glob, then the longest ending', () => {
		expect(languageOf(String.raw`C:\project\TSConfig.JSON`)).toBe('jsonc');
		expect(languageOf('/project/tsconfig.base.json')).toBe('jsonc');
		expect(languageOf('/project/package.json')).toBe('json');
		expect(languageOf('/project/docker-compose.prod.yml')).toBe('dockercompose');
		expect(languageOf('/project/out/app.js.map')).toBe('json');
		expect(languageOf('/project/a.prompt.md')).toBe('prompt');
		expect(languageOf('/project/a.y.x')).toBe('later');
	});

	it('matches a glob with a folder against the whole path, of either kind', () => {
		expect(languageOf(String.raw`C:\project\.git\config`)).toBe('properties');
		expect(languageOf('/project/.git/config')).toBe('properties');
		expect(languageOf('/project/.github/agents/review.md')).toBe('chatagent');
		expect(languageOf('/project/agents/review.md')).toBe('markdown');
	});

	it("splits a POSIX machine's path at slashes alone", () => {
		expect(languageOf(String.raw`/project/a\makefile`)).toBe('plaintext');
		expect(languageOf(String.raw`project\makefile`)).toBe('makefile');
	});

	it('leaves to other languages only the files that none of VS Code claims', () => {
		expect(languageOf('/project/Main.kt')).toBe('kotlin');
		expect(languageOf('/project/main.ts')).toBe('typescript');
		expect(languageOf('/project/.gitattributes')).toBe('properties');
		expect(languageOf('/project/config')).toBe('ini');
		expect(languageOf('/project/a.x')).toBe('later');
		expect(languageOf('/project/LICENSE')).toBe('plaintext');
	});

	it('goes by the start of the first line of a file no name claims', () => {
		const script = '#!/usr/bin/env node\r\nconsole.log();';
		expect(languageOf('/project/run', script)).toBe('javascript');
		expect(languageOf('/project/run', `\uFEFF${script}`)).toBe('javascript');
		expect(languageOf('/project/run', `\n${script}`)).toBe('plaintext');
		expect(languageOf('/project/package.json', script)).toBe('json');
		expect(languageOf('/project/picture', '<svg>')).toBe('xml');
		expect(languageOf('/project/notes', '@later')).toBe('later');
		expect(languageOf('/project/notes', ' @later')).toBe('plaintext');
	});
});
