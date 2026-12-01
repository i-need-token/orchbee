import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../../../file-session';
import { planTextSearch, type TextSearchInput } from '../text-search-query';

const INPUT: TextSearchInput = {
	caseSensitive: false,
	excludes: '',
	includes: '',
	only: null,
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
		planTextSearch({ ...INPUT, ...input }, root, rules, null).admits(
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

	it('reads only the files given that the boxes name, whatever the exclude settings say', () => {
		const at = (...segments: string[]) => segments.join(rules.separator);
		const kept = at(root, 'node_modules', '[id].ts');
		const beside = at(`${root}-notes`, 'main.ts');
		const files = [kept, at(root, 'guide.md'), beside];
		const input = { ...INPUT, excludes: '*.md' };
		const { admits: takes, query } = planTextSearch(input, root, rules, files);
		expect(query).toMatchObject({
			excludes: [],
			folders: [
				{ includes: ['node_modules/[[]id[]].ts'], path: root },
				{ includes: ['main.ts'], path: `${root}-notes` },
			],
			includes: [],
			useIgnoreFiles: false,
		});
		expect([kept, at(root, 'guide.md'), at(root, 'other.ts'), beside].filter(takes)).toEqual([
			kept,
			beside,
		]);
	});
});
