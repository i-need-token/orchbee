import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../file-resource';
import { filePathKey } from '../filePathKey';

const MACOS: FilePathRules = { caseSensitive: false, os: 'macos', separator: '/' };
const LINUX: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const WINDOWS: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };

// "Café" and "Ünïcode.md" composed, and decomposed as HFS+ and some programs store names.
const COMPOSED = ['Café', 'Ünïcode.md'];
const DECOMPOSED = ['Café', 'Ünïcode.md'];

function key(rules: FilePathRules, root: string, names: readonly string[]): string {
	return filePathKey([root, ...names].join(rules.separator), rules);
}

describe('filePathKey', () => {
	it('keys both Unicode forms of a name alike on macOS, whose volumes find either', () => {
		const decomposed = key(MACOS, '/Users/me', DECOMPOSED);
		expect(decomposed).toBe(key(MACOS, '/Users/me', COMPOSED));
		expect(decomposed).toBe(
			key(
				MACOS,
				'/USERS/ME',
				COMPOSED.map((name) => name.toUpperCase()),
			),
		);
	});

	it('keeps the two forms apart on Linux and Windows, where they name two files', () => {
		expect(key(LINUX, '/home/me', DECOMPOSED)).not.toBe(key(LINUX, '/home/me', COMPOSED));
		expect(key(WINDOWS, 'C:', DECOMPOSED)).not.toBe(key(WINDOWS, 'C:', COMPOSED));
	});
});
