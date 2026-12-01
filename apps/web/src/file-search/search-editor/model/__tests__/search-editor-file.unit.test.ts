import { describe, expect, it } from 'vitest';

import type { FileTabSearch } from '../../../../file-overlay';
import { DEFAULT_SEARCH_EDITOR_CONFIG } from '../search-editor-config';
import { readSearchEditorFile, writeSearchEditorFile } from '../search-editor-file';

const RESULTS = '1 result - 1 file\n\na.ts:\n  1: # Query: not a head\n';

describe("a search editor's file", () => {
	it("keeps the search above the results in VS Code's format", () => {
		const config: FileTabSearch = {
			caseSensitive: true,
			contextLines: 2,
			excludes: '*.md',
			includes: './src',
			only: 'open-editors',
			pattern: 'a\\b\nc',
			regex: true,
			showDetails: true,
			useExcludeSettings: false,
			wholeWord: true,
		};
		const text = writeSearchEditorFile(config, RESULTS);
		expect(text.split('\n').slice(0, 6)).toEqual([
			String.raw`# Query: a\\b\nc`,
			'# Flags: CaseSensitive WordMatch RegExp OpenEditors IgnoreExcludeSettings',
			'# Including: ./src',
			'# Excluding: *.md',
			'# ContextLines: 2',
			'',
		]);
		expect(readSearchEditorFile(text)).toEqual({ config, results: RESULTS });
	});

	it('reads what a file leaves out as VS Code does', () => {
		expect(readSearchEditorFile('# Query: a\r\n\r\nresults\r\n\r\nmore')).toEqual({
			config: { ...DEFAULT_SEARCH_EDITOR_CONFIG, pattern: 'a' },
			results: 'results\r\n\r\nmore',
		});
		// A file without an empty line holds no results.
		expect(readSearchEditorFile('# Query: a')).toEqual({
			config: { ...DEFAULT_SEARCH_EDITOR_CONFIG, pattern: 'a' },
			results: '',
		});
	});
});
