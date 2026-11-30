import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../../../file-session';
import { saveAsFieldPath, saveAsNameSelection, saveAsVerdict } from '../save-as-paths';

const LINUX: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const WINDOWS: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };

/** Whether a new file may take the name, as Enter on it in an existing folder finds. */
function isValidFileName(name: string, os: FilePathRules['os']): boolean {
	return saveAsVerdict('missing', 'directory', name, os) === 'save';
}

describe('save-as-paths', () => {
	it('takes the names VS Code allows a new file on each system', () => {
		for (const name of ['', '   ', '.', '..', 'a'.repeat(256), 'a/b']) {
			expect(isValidFileName(name, 'linux')).toBe(false);
		}
		for (const name of ['notes.txt', '.gitignore', 'a\\b', 'con', 'trailing.', 'a'.repeat(255)]) {
			expect(isValidFileName(name, 'linux')).toBe(true);
		}
		for (const name of ['a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'a\\b', 'CON', 'nul.txt']) {
			expect(isValidFileName(name, 'windows')).toBe(false);
		}
		for (const name of ['lpt1', 'Com9.log', 'clock$', 'trailing.', 'trailing ', ' leading']) {
			expect(isValidFileName(name, 'windows')).toBe(false);
		}
		for (const name of ['notes.txt', '.gitignore', 'console.log', 'lpt', 'com10']) {
			expect(isValidFileName(name, 'windows')).toBe(true);
		}
	});

	it('reads the field as an absolute path of the machine, with ~ for the home directory', () => {
		expect(saveAsFieldPath('/repo/src/a.ts', LINUX, '/home/me')).toEqual({
			folder: '/repo/src/',
			name: 'a.ts',
		});
		expect(saveAsFieldPath('~/notes.txt', LINUX, '/home/me')).toEqual({
			folder: '/home/me/',
			name: 'notes.txt',
		});
		expect(saveAsFieldPath('~', LINUX, '/home/me')).toEqual({ folder: '/home/me/', name: '' });
		expect(saveAsFieldPath('/repo/./src/../docs/', LINUX, '/')).toEqual({
			folder: '/repo/docs/',
			name: '',
		});
		expect(saveAsFieldPath('/../..', LINUX, '/')).toEqual({ folder: '/', name: '' });
		expect(saveAsFieldPath('C:/repo/a.ts', WINDOWS, 'C:\\Users\\me')).toEqual({
			folder: 'C:\\repo\\',
			name: 'a.ts',
		});
		expect(saveAsFieldPath('~\\a.ts', WINDOWS, 'C:\\Users\\me')).toEqual({
			folder: 'C:\\Users\\me\\',
			name: 'a.ts',
		});
		expect(saveAsFieldPath('D:\\', WINDOWS, 'C:\\Users\\me')).toEqual({ folder: 'D:\\', name: '' });
		for (const text of ['', 'repo/a.ts', '~me/a.ts', 'C:']) {
			expect(saveAsFieldPath(text, LINUX, '/home/me')).toBeNull();
		}
		for (const text of ['', 'repo\\a.ts', 'C:', '\\\\server\\share\\a.ts', '/repo/a.ts']) {
			expect(saveAsFieldPath(text, WINDOWS, 'C:\\Users\\me')).toBeNull();
		}
	});

	it('selects the name without its extension, as VS Code opens its dialog', () => {
		expect(saveAsNameSelection('/repo/notes.txt', 'notes.txt')).toEqual([6, 11]);
		expect(saveAsNameSelection('/repo/a.b.c', 'a.b.c')).toEqual([6, 9]);
		expect(saveAsNameSelection('/repo/.gitignore', '.gitignore')).toEqual([6, 16]);
		expect(saveAsNameSelection('/repo/Makefile', 'Makefile')).toEqual([6, 14]);
	});

	it("checks a chosen file in VS Code's order", () => {
		expect(saveAsVerdict('directory', 'directory', 'docs', 'linux')).toBe('folder-exists');
		expect(saveAsVerdict('file', 'directory', 'a.txt', 'linux')).toBe('overwrite');
		expect(saveAsVerdict('missing', 'missing', 'a:b', 'windows')).toBe('invalid-name');
		expect(saveAsVerdict('missing', 'missing', 'a.txt', 'linux')).toBe('parent-missing');
		expect(saveAsVerdict('missing', 'file', 'a.txt', 'linux')).toBe('parent-missing');
		expect(saveAsVerdict('missing', 'directory', 'a.txt', 'linux')).toBe('save');
	});
});
