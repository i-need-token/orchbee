import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../../../file-session';
import { planTextSearch, type TextSearchInput } from '../text-search-query';

const INPUT: TextSearchInput = {
	caseSensitive: false,
	excludes: '',
	includes: '',
	pattern: 'needle',
	regex: false,
	useExcludeSettings: true,
	wholeWord: false,
};

const MACHINES: readonly [string, FilePathRules, string][] = [
	['Windows', { caseSensitive: false, os: 'windows', separator: '\\' }, 'C:\\repo'],
	['POSIX', { caseSensitive: true, os: 'linux', separator: '/' }, '/repo'],
];

describe.each(MACHINES)('the open files a search admits on %s', (_machine, rules, root) => {
	const admits = (input: Partial<TextSearchInput>, ...segments: string[]) =>
		planTextSearch({ ...INPUT, ...input }, root, rules).admits(
			[root, ...segments].join(rules.separator),
		);

	it('leaves out what a glob to exclude names at any depth', () => {
		expect(admits({ excludes: '*.md' }, 'guide.md')).toBe(false);
		expect(admits({ excludes: '*.md' }, 'src', 'b', 'guide.md')).toBe(false);
		expect(admits({ excludes: 'src' }, 'src', 'b', 'guide.md')).toBe(false);
		expect(admits({ excludes: '*.md' }, 'src', 'b', 'main.ts')).toBe(true);
	});

	it('takes only what a glob or a folder to include names', () => {
		expect(admits({ includes: '*.ts' }, 'src', 'main.ts')).toBe(true);
		expect(admits({ includes: '*.ts' }, 'src', 'guide.md')).toBe(false);
		expect(admits({ includes: './src/a' }, 'src', 'a', 'main.ts')).toBe(true);
		expect(admits({ includes: './src/a' }, 'src', 'b', 'main.ts')).toBe(false);
	});
});
