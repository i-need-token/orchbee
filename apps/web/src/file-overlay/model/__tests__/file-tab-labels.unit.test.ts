import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { fileFolderDescriptions } from '../file-tab-labels';

interface GeneratedFile {
	readonly drive: 'C' | 'D';
	readonly folders: readonly string[];
	readonly name: string;
	readonly style: 'drive' | 'posix' | 'unc';
}

const fileArbitrary: fc.Arbitrary<GeneratedFile> = fc.record({
	drive: fc.constantFrom('C', 'D'),
	// Few names on purpose, so that folders share runs and the shortest unique run is searched.
	folders: fc.array(fc.constantFrom('a', 'b', 'src', 'a b', 'lib'), { maxLength: 4 }),
	name: fc.constantFrom('index.ts', 'a.ts', 'README.md'),
	style: fc.constantFrom('drive', 'posix', 'unc'),
});

function pathOf(file: GeneratedFile): string {
	switch (file.style) {
		case 'drive':
			return `${file.drive}:\\${[...file.folders, file.name].join('\\')}`;
		case 'posix':
			return `/${[...file.folders, file.name].join('/')}`;
		case 'unc':
			return `\\\\server\\share\\${[...file.folders, file.name].join('\\')}`;
	}
}

function tabOf(file: GeneratedFile): { readonly name: string; readonly path: string } {
	return { name: file.name, path: pathOf(file) };
}

/** Which folder holds the file, independent of how its path spells it. */
function folderOf(file: GeneratedFile): string {
	return `${file.style}:${file.style === 'drive' ? file.drive : ''}:${file.folders.join('/')}`;
}

const rowArbitrary = fc.array(fileArbitrary, { maxLength: 8, minLength: 1 });

describe('fileFolderDescriptions', () => {
	it('describes exactly the names that several folders share', () => {
		fc.assert(
			fc.property(rowArbitrary, (files) => {
				const descriptions = fileFolderDescriptions(files.map(tabOf), null);
				files.forEach((file, index) => {
					const sharing = files.filter((other) => other.name === file.name);
					const folders = new Set(sharing.map(folderOf));
					expect(descriptions[index] === '').toBe(folders.size < 2);
					files.forEach((other, otherIndex) => {
						if (other.name !== file.name) return;
						// Two tabs of one name read the same exactly when their files share a folder.
						expect(descriptions[index] === descriptions[otherIndex]).toBe(
							folderOf(file) === folderOf(other),
						);
					});
				});
			}),
		);
	});

	it('describes a tab the same wherever it stands in the row', () => {
		const rowAndOrder = rowArbitrary.chain((files) =>
			fc.tuple(
				fc.constant(files),
				fc.shuffledSubarray(files, { maxLength: files.length, minLength: files.length }),
			),
		);
		fc.assert(
			fc.property(rowAndOrder, ([files, reordered]) => {
				const descriptionOf = (row: readonly GeneratedFile[]) => {
					const descriptions = fileFolderDescriptions(row.map(tabOf), null);
					return new Map(row.map((file, index) => [pathOf(file), descriptions[index]]));
				};
				expect(descriptionOf(reordered)).toStrictEqual(descriptionOf(files));
			}),
		);
	});

	// VS Code's own `shorten` cases (src/vs/base/test/common/labels.test.ts) that describe folders a
	// file can have: two tabs of one name read the folder parts VS Code shows.
	it.each([
		[
			['a/b', 'c/d', 'e/f'],
			['…/b', '…/d', '…/f'],
		],
		[
			['a/b', 'a/b/c'],
			['…/b', '…/c'],
		],
		[
			['/a/b', '/a/c'],
			['/a/b', '/a/c'],
		],
		[
			['a/b/c', 'd/b/c'],
			['a/…', 'd/…'],
		],
		[
			['d/e/a/b/c', 'd/b/c'],
			['…/a/…', 'd/b/…'],
		],
		[
			['a/b/c/d', 'a/f/b/c/d'],
			['a/b/…', '…/f/…'],
		],
		[
			['/x/b', '/y/b'],
			['/x/…', '/y/…'],
		],
		[
			['a/b/c', 'd/b/C'],
			['…/c', '…/C'],
		],
		[
			['x:\\a\\b', 'x:\\a\\c'],
			['x:\\…\\b', 'x:\\…\\c'],
		],
		[
			['x:\\a\\b\\c', 'x:\\0\\a\\b\\c'],
			['x:\\a\\…', 'x:\\0\\…'],
		],
		[
			['x:\\a\\b', 'y:\\x\\a\\b'],
			['x:\\…', 'y:\\…'],
		],
		[
			['\\\\x\\b', '\\\\y\\b'],
			['\\\\x\\…', '\\\\y\\…'],
		],
		[
			['\\\\a\\b', '\\\\a\\c'],
			['\\\\a\\b', '\\\\a\\c'],
		],
	])('describes the folders %j as %j', (folders, descriptions) => {
		const tabs = folders.map((folder) => ({
			name: 'x.ts',
			path: `${folder}${folder.includes('\\') ? '\\' : '/'}x.ts`,
		}));
		expect(fileFolderDescriptions(tabs, null)).toStrictEqual(descriptions);
	});
});
