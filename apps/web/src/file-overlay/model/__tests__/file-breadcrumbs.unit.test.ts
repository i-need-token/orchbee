import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../../../file-session';
import { fileBreadcrumbs } from '../file-breadcrumbs';

const LINUX: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const WINDOWS: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };

interface Row {
	readonly names: readonly string[];
	readonly path: string;
	readonly root: string | null;
	readonly rules: FilePathRules;
	readonly whole?: boolean;
}

const ROWS: readonly Row[] = [
	{ names: ['src', 'a.ts'], path: '/w/p/src/a.ts', root: '/w/p', rules: LINUX },
	{ names: ['w', 'p-2', 'a.ts'], path: '/w/p-2/a.ts', root: '/w/p', rules: LINUX },
	{ names: ['W', 'p', 'a.ts'], path: '/W/p/a.ts', root: '/w/p', rules: LINUX },
	{ names: ['w', 'p', 'a.ts'], path: '/w/p/a.ts', root: null, rules: LINUX },
	{ names: ['w', 'p', 'a.ts'], path: '/w/p/a.ts', root: '/w/p', rules: LINUX, whole: true },
	{ names: ['w', 'a.ts'], path: '/w/a.ts', root: '/', rules: LINUX },
	{ names: ['src', 'a.ts'], path: 'C:\\W\\src\\a.ts', root: 'c:\\w', rules: WINDOWS },
	{ names: ['C:', 'W', 'a.ts'], path: 'c:\\W\\a.ts', root: 'd:\\w', rules: WINDOWS },
	{ names: ['W', 'a.ts'], path: 'C:\\W\\a.ts', root: 'C:\\', rules: WINDOWS },
	{ names: ['share', 'a.ts'], path: '\\\\server\\share\\a.ts', root: 'C:\\W', rules: WINDOWS },
	{ names: ['a.ts'], path: '\\\\server\\share\\a.ts', root: '\\\\SERVER\\share', rules: WINDOWS },
];

describe('fileBreadcrumbs', () => {
	it.each(ROWS)('names $path below $root as $names', ({ names, path, root, rules, whole }) => {
		const segments = fileBreadcrumbs({ path, whole: whole ?? false }, { root, rules });
		expect(segments.map(({ name }) => name)).toEqual(names);
		// Every segment but the last is a folder, and the last is the file itself.
		expect(segments.map(({ directory }) => directory)).toEqual(
			names.map((_, index) => index < names.length - 1),
		);
		expect(segments.at(-1)?.path).toBe(path);
	});
});
