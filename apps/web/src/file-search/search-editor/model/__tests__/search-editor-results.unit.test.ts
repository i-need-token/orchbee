import { describe, expect, it } from 'vitest';

import type { FilePathRules, FileTextFile } from '../../../../file-session';
import { SearchEditorMatches, searchEditorResults } from '../search-editor-results';
import { searchEditorLabel, searchEditorPath, searchEditorTarget } from '../search-editor-target';

const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const ROOT = '/repo';

const TEXTS = {
	limitHit: 'limit',
	noResults: 'none',
	summary: (results: number, files: number) => `${results} in ${files}`,
};

function resultsOf(batches: readonly (readonly FileTextFile[])[]) {
	const matches = new SearchEditorMatches(RULES);
	for (const batch of batches) matches.add(batch);
	const results = searchEditorResults(matches.files([ROOT]), {
		label: (path) => searchEditorLabel(path, ROOT, RULES),
		limitHit: false,
		texts: TEXTS,
	});
	const lines = results.text.split('\n');
	const marked = results.ranges.map(
		({ endColumn, endLineNumber, startColumn, startLineNumber }) => {
			expect(endLineNumber).toBe(startLineNumber);
			return lines[startLineNumber - 1]?.slice(startColumn - 1, endColumn - 1);
		},
	);
	return { lines, marked };
}

/** A match on one line, at the first place of `text` in it. */
function match(line: number, preview: string, text: string): FileTextFile['matches'][number] {
	const start = preview.indexOf(text);
	const end = start + text.length;
	return {
		preview,
		ranges: [{ preview: [0, start, 0, end], source: [line, start, line, end] }],
	};
}

describe("a search editor's results", () => {
	it('show each matched line once among those around it, with every match marked', () => {
		const { lines, marked } = resultsOf([
			[
				{
					context: [
						{ line: 6, text: 'before' },
						{ line: 8, text: 'between' },
						{ line: 10, text: 'after' },
					],
					matches: [match(7, 'an alpha', 'alpha'), match(9, 'alpha alpha', 'alpha')],
					path: '/repo/lib/b.ts',
				},
				{ context: [], matches: [match(0, 'alpha\r', 'alpha')], path: '/repo/a.ts' },
			],
			// The same file's later matches come in a batch of their own, one on a line shown already.
			[
				{
					context: [{ line: 97, text: 'near' }],
					matches: [
						{
							preview: 'alpha alpha',
							ranges: [{ preview: [0, 6, 0, 11], source: [9, 6, 9, 11] }],
						},
						{
							preview: 'x alpha\nalpha y',
							ranges: [{ preview: [0, 2, 1, 5], source: [98, 2, 99, 5] }],
						},
					],
					path: '/repo/lib/b.ts',
				},
			],
		]);
		expect(lines).toEqual([
			'5 in 2',
			'',
			'a.ts:',
			'  1: alpha',
			'',
			'lib/b.ts:',
			'    7  before',
			'    8: an alpha',
			'    9  between',
			'   10: alpha alpha',
			'   11  after',
			'',
			'   98  near',
			'   99: x alpha',
			'  100: alpha y',
			'',
		]);
		expect(marked).toEqual(['alpha', 'alpha', 'alpha', 'alpha', 'alpha', 'alpha']);
	});

	it('lead back from every line to its place in its file', () => {
		const { lines } = resultsOf([
			[{ context: [], matches: [match(7, 'an alpha', 'alpha')], path: '/repo/lib/b.ts' }],
		]);
		const lineAt = (line: number) => lines[line - 1] ?? '';
		const line = lines.findIndex((each) => each.includes('an alpha')) + 1;
		const column = lineAt(line).indexOf('alpha') + 1;
		const target = searchEditorTarget(lineAt, { column, line });
		expect(target).toEqual({ label: 'lib/b.ts', place: { column: 3, line: 7 } });
		expect(searchEditorPath(target?.label ?? '', ROOT, RULES)).toBe('/repo/lib/b.ts');
	});
});
