import { describe, expect, it } from 'vitest';

import { fileContentTitle } from '../workbench-file-content-places';

const POSIX = {
	root: '/repo',
	rules: { caseSensitive: true, os: 'linux', separator: '/' },
} as const;
const WINDOWS = {
	root: 'C:\\repo',
	rules: { caseSensitive: false, os: 'windows', separator: '\\' },
} as const;

describe('fileContentTitle', () => {
	it.each([
		['notes.md', '/repo/docs/notes.md', POSIX, 'docs/', 'notes.md'],
		['notes.md', 'c:\\Repo\\docs\\notes.md', WINDOWS, 'docs\\', 'notes.md'],
		['Preview notes.md', '/repo/docs/notes.md', POSIX, 'Preview docs/', 'notes.md'],
		['notes.md (Working Tree)', '/repo/docs/notes.md', POSIX, 'docs/', 'notes.md (Working Tree)'],
		['notes.md', '/repository/notes.md', POSIX, '/repository/', 'notes.md'],
	])('puts the folder before the name in %s at %s', (label, path, place, folder, name) => {
		expect(fileContentTitle({ label, path }, place)).toEqual({ folder, name });
	});

	it('leaves a label that says all there is', () => {
		expect(
			fileContentTitle({ label: 'Preview notes.md', path: '/repo/notes.md' }, POSIX),
		).toBeNull();
		expect(fileContentTitle({ label: 'a.ts ↔ b.ts', path: null }, POSIX)).toBeNull();
	});
});
