import { describe, expect, it } from 'vitest';

import type { FileTextQuery } from '../../../../file-session';
import { splitServerTextQuery } from '../splitServerTextQuery';

function query(folders: FileTextQuery['folders']): FileTextQuery {
	return {
		caseSensitive: false,
		context: 0,
		excludes: [],
		folders,
		followSymlinks: true,
		includes: [],
		maxResults: 20_000,
		multiline: false,
		pattern: 'needle',
		preview: { charsPerLine: 1000, matchLines: 1 },
		regex: false,
		useIgnoreFiles: false,
		useParentIgnoreFiles: false,
		wholeWord: false,
	};
}

describe('a query that names more than one request carries', () => {
	it('is split into requests that fit and together name every folder and include once', () => {
		const many = Array.from({ length: 300 }, (_, index) => `apps/web/src/a-folder/${index}.ts`);
		const whole = query([
			{ includes: many, path: '/repo' },
			{ includes: [], path: '/other' },
			{ includes: ['notes.md'], path: '/notes' },
		]);
		const fits = ({ folders }: FileTextQuery): boolean =>
			folders.flatMap(({ includes }) => includes).length <= 250;
		const parts = splitServerTextQuery(whole, fits);
		expect(parts.every(fits)).toBe(true);
		const named = (folders: FileTextQuery['folders']) =>
			folders.flatMap(({ includes, path }) =>
				includes.length === 0 ? [path] : includes.map((include) => `${path} ${include}`),
			);
		expect(parts.flatMap(({ folders }) => named(folders))).toEqual(named(whole.folders));
	});

	it('names no more globs for a folder than a Windows command line takes', () => {
		const many = Array.from({ length: 400 }, (_, index) => `apps/web/src/a-folder/${index}.ts`);
		const parts = splitServerTextQuery(query([{ includes: many, path: '/repo' }]), () => true);
		for (const { includes } of parts.flatMap(({ folders }) => folders)) {
			// rg is handed a glob for every folder down to a file too.
			const globs = includes.flatMap((include) =>
				include.split('/').map((_, index, segments) => segments.slice(0, index + 1).join('/')),
			);
			expect(globs.map((glob) => `-g "/${glob}"`).join(' ').length).toBeLessThan(32_767);
		}
	});

	it('stays whole while one request carries it, and where nothing is left to split', () => {
		const whole = query([{ includes: ['a.ts', 'b.ts'], path: '/repo' }]);
		expect(splitServerTextQuery(whole, () => true)).toEqual([whole]);
		const one = query([{ includes: ['a.ts'], path: '/repo' }]);
		expect(splitServerTextQuery(one, () => false)).toEqual([one]);
	});
});
