import { describe, expect, it } from 'vitest';

import { sameDirectorySpelling } from '../sameDirectorySpelling';

// The Rust protocol's and native Clients' own cases, so a Worktree this Client names is the one the
// TUI and CLI name. Each result stays beside its input, so a failure names the case.
describe('sameDirectorySpelling', () => {
	it('compares POSIX spellings exactly and never equals them to Windows ones', () => {
		const others = [
			'/Trees/a',
			'/trees/A',
			'/trees/a/',
			'/trees//a',
			String.raw`\trees\a`,
			'C:/trees/a',
		];
		expect(sameDirectorySpelling('/trees/a', '/trees/a')).toBe(true);
		expect(
			others.map((other) => [
				other,
				sameDirectorySpelling('/trees/a', other) || sameDirectorySpelling(other, '/trees/a'),
			]),
		).toEqual(others.map((other) => [other, false]));
	});

	it('lets Windows spellings differ only in separators, a trailing separator and ASCII case', () => {
		expect(sameDirectorySpelling('C:\\Trees\\A\\', 'c:/trees/a')).toBe(true);
		expect(sameDirectorySpelling('c:\\TREES\\猫\\', 'C:/trees/猫')).toBe(true);
		expect(sameDirectorySpelling('C:/trees/猫x', 'C:/trees/猫')).toBe(false);
	});
});
