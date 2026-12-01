import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FileTabSearchResults } from '../../../../file-overlay';
import { MemoryFileSessionPort } from '../../../../file-session';
import { searchBoxHistories } from '../../../model';
import { DEFAULT_SEARCH_EDITOR_CONFIG } from '../search-editor-config';
import { writeSearchEditorFile } from '../search-editor-file';
import { SearchEditorModel } from '../SearchEditorModel';

const WORKSPACE = '0123456789abcdef0123456789abcdef';

/** A search editor over two files, whose searches answer as the test flushes the port. */
function searchEditor(pattern: string) {
	const port = new MemoryFileSessionPort({
		answering: 'manual',
		capabilities: ['files', 'files-search'],
	});
	port.writeFile('/repo/a.ts', 'alpha');
	port.writeFile('/repo/b.ts', 'beta');
	port.setRoot(WORKSPACE, '/repo');
	const session = port.open(WORKSPACE);
	const model = new SearchEditorModel({
		histories: searchBoxHistories(),
		hold: { release: () => undefined, session },
		openTexts: () => ({
			files: () => [],
			list: () => [],
			newFiles: () => new Map(),
			subscribe: () => () => undefined,
		}),
		search: { ...DEFAULT_SEARCH_EDITOR_CONFIG, pattern },
		texts: () => ({
			limitHit: 'limit',
			noResults: 'none',
			summary: (results, files) => `${results} in ${files}`,
		}),
	});
	const accepted: string[] = [];
	const document = {
		accept: (text: string) => accepted.push(text),
		getState: () => ({ kind: 'text', model: { getValue: () => accepted.at(-1) ?? '' } }),
		subscribe: () => () => undefined,
		untitled: true,
	} as unknown as FileTabSearchResults['document'];
	model.attach({ document, mark: () => undefined, marked: () => [], searched: () => undefined });
	return { accepted, model, port };
}

/** Lets every answer the port owes arrive, and what follows from it. */
async function settle(port: MemoryFileSessionPort): Promise<void> {
	for (let turn = 0; turn < 8; turn += 1) {
		port.flush();
		await vi.advanceTimersByTimeAsync(0);
	}
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('SearchEditorModel', () => {
	it('shows the results of the newest search alone, and none of a search its boxes have left', async () => {
		const { accepted, model, port } = searchEditor('alpha');
		await settle(port);
		void model.search();
		model.update({ pattern: 'beta' });
		void model.search();
		await settle(port);
		expect(accepted).toHaveLength(1);
		expect(accepted[0]).toContain('b.ts:\n  1: beta');
		expect(accepted[0]).not.toContain('a.ts');

		void model.search();
		model.update({ pattern: 'alpha' });
		await settle(port);
		expect(accepted).toHaveLength(1);
		void model.search();
		await settle(port);
		expect(accepted.at(-1)).toContain('a.ts:\n  1: alpha');
		model.dispose();
	});

	it("takes its search from its file's text, which a search that runs goes ahead of", async () => {
		const { accepted, model, port } = searchEditor('');
		await settle(port);
		const file = writeSearchEditorFile(
			{ ...DEFAULT_SEARCH_EDITOR_CONFIG, pattern: 'beta', wholeWord: true },
			'kept results',
		);
		expect(model.codec.decode(file)).toBe('kept results');
		expect(model.getState().boxes).toMatchObject({ pattern: 'beta', wholeWord: true });

		model.update({ pattern: 'alpha' });
		void model.search();
		model.codec.decode(file);
		expect(model.getState().boxes).toMatchObject({ pattern: 'alpha' });
		await settle(port);
		expect(accepted.at(-1)).toContain('a.ts:\n  1: alpha');
		expect(model.codec.encode('results')).toContain('# Query: alpha\n');
		model.dispose();
	});
});
