import { afterEach, describe, expect, it, vi } from 'vitest';

import type { IncomingItem } from '../incoming-files';
import { createExplorerFiles, explorerItem } from './explorer-file-harness';

const encoder = new TextEncoder();

/** A file outside Orchbee; null for one whose content is gone by the time it is read. */
function outsideFile(name: string, text: string | null): File {
	const file = new File([text ?? ''], name);
	file.arrayBuffer = () =>
		text === null
			? Promise.reject(new Error('The file went.'))
			: Promise.resolve(encoder.encode(text).buffer);
	return file;
}

class OutsideEntry implements FileSystemFileEntry, FileSystemDirectoryEntry {
	readonly isDirectory: boolean;
	readonly isFile: boolean;
	readonly name: string;
	readonly #content: File | readonly OutsideEntry[];

	constructor(name: string, content: File | readonly OutsideEntry[]) {
		this.name = name;
		this.isFile = content instanceof File;
		this.isDirectory = !this.isFile;
		this.#content = content;
	}

	get filesystem(): never {
		throw new Error('Nothing reads the file system of an entry.');
	}

	get fullPath(): string {
		return `/${this.name}`;
	}

	createReader(): FileSystemDirectoryReader {
		const left = this.#content instanceof File ? [] : [...this.#content];
		return { readEntries: (read) => read(left.splice(0)) };
	}

	file(read: (file: File) => void): void {
		if (this.#content instanceof File) read(this.#content);
	}

	getDirectory(): void {}
	getFile(): void {}
	getParent(): void {}
}

/** What a drop brings, in its order: a file by its text, or a folder by what it holds. */
function incoming(
	named: Readonly<Record<string, string | readonly OutsideEntry[] | null>>,
): readonly IncomingItem[] {
	return Object.entries(named).map(([name, held], place) =>
		typeof held === 'string' || held === null
			? { directory: false, entry: null, file: outsideFile(name, held), name, place }
			: { directory: true, entry: new OutsideEntry(name, held), file: null, name, place },
	);
}

const ELSEWHERE = Promise.resolve(null);

afterEach(() => {
	vi.useRealTimers();
});

describe('drops on the Explorer from outside Orchbee', () => {
	it('copy what has its place free, ask about each name that is taken, and undo what they brought', async () => {
		const harness = await createExplorerFiles([
			'/w/into/b.txt',
			'/w/into/c.txt',
			'/w/into/lib/x.ts',
			'/w/into/lib/y.ts',
		]);
		const done = harness.imports.drop(
			incoming({
				'a.txt': 'new a',
				'b.txt': 'new b',
				'c.txt': 'new c',
				lib: [
					new OutsideEntry('x.ts', outsideFile('x.ts', 'new x')),
					new OutsideEntry('z.ts', outsideFile('z.ts', 'new z')),
				],
			}),
			explorerItem('/w/into/'),
			ELSEWHERE,
		);
		await harness.flush();
		expect(await harness.answer('primary')).toBe(
			'A file or folder with the name “b.txt” already exists in the destination folder. Do you want to replace it?',
		);
		expect(await harness.answer('cancel')).toBe(
			'A file or folder with the name “c.txt” already exists in the destination folder. Do you want to replace it?',
		);
		expect(await harness.answer('primary')).toBe(
			'A folder with the name “lib” already exists in the destination folder. Do you want to merge or replace it?',
		);
		await harness.answered(done);
		const brought = ['/w/into/a.txt', '/w/into/b.txt'];
		const left = ['/w/into/c.txt', '/w/into/lib/x.ts', '/w/into/lib/y.ts', '/w/into/lib/z.ts'];
		const leftText = ['text of /w/into/c.txt', 'new x', 'text of /w/into/lib/y.ts', 'new z'];
		expect(await harness.read(...brought, ...left)).toEqual(['new a', 'new b', ...leftText]);
		expect(harness.opened).toEqual([]);
		const [element] = harness.elements;
		expect(element).toMatchObject({ confirmBeforeUndo: true, label: 'Import 2 resources' });
		const { signal } = new AbortController();
		await harness.answered(element?.undo(signal) ?? Promise.resolve(null));
		expect(await harness.read(...brought, ...left)).toEqual([null, null, ...leftText]);
		await harness.answered(element?.redo(signal) ?? Promise.resolve(null));
		expect(await harness.read(...brought)).toEqual(['new a', 'new b']);
		expect(harness.cards).toEqual([]);
	});

	it('ask before folders join the root, and open a single file', async () => {
		const harness = await createExplorerFiles(['/w/a.txt']);
		const folder = { lib: [new OutsideEntry('x.ts', outsideFile('x.ts', 'new x'))] };
		const declined = harness.imports.drop(incoming(folder), explorerItem('/w/a.txt'), ELSEWHERE);
		expect(await harness.answer('cancel')).toBe('Are you sure you want to copy “lib”?');
		await harness.answered(declined);
		const copied = harness.imports.drop(incoming(folder), null, ELSEWHERE);
		expect(await harness.answer('primary')).toBe('Are you sure you want to copy “lib”?');
		await harness.answered(copied);
		await harness.answered(
			harness.imports.drop(incoming({ 'b.txt': 'new b' }), explorerItem('/w/lib/'), ELSEWHERE),
		);
		expect(await harness.read('/w/lib/x.ts', '/w/lib/b.txt')).toEqual(['new x', 'new b']);
		expect(harness.opened).toEqual(['/w/lib/b.txt']);
	});

	it('refuse an item that would land on or in itself, or on a folder that holds it', async () => {
		const files = ['/w/a.txt', '/w/lib/sub/x.ts', '/w/lib/deep/lib/y.ts'];
		const harness = await createExplorerFiles(files);
		const drop = async (
			named: Parameters<typeof incoming>[0],
			target: string | null,
			source: string,
		): Promise<void> => {
			const done = harness.imports.drop(
				incoming(named),
				target === null ? null : explorerItem(target),
				Promise.resolve([source]),
			);
			if (target === null && 'lib' in named) await harness.answer('primary');
			await harness.answered(done);
		};
		await drop({ 'a.txt': 'text of /w/a.txt' }, null, '/w/a.txt');
		await drop({ lib: [] }, '/w/lib/sub/', '/w/lib');
		await drop({ lib: [] }, null, '/w/lib/deep/lib');
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'Unable to copy “a.txt” (it would be copied onto or into itself)',
			'Unable to copy “lib” (it would be copied onto or into itself)',
			'Unable to copy “lib” (it would replace the folder it is in)',
		]);
		expect(await harness.read(...files, '/w/lib/sub/lib')).toEqual([
			...files.map((path) => `text of ${path}`),
			null,
		]);
		expect(harness.elements).toEqual([]);
	});

	it('stop where they are called off, with what arrived to undo', async () => {
		const harness = await createExplorerFiles(['/w/into/']);
		vi.useFakeTimers();
		const done = harness.imports.drop(
			incoming({ 'a.txt': 'new a', 'b.txt': 'new b', 'c.txt': 'new c' }),
			explorerItem('/w/into/'),
			ELSEWHERE,
		);
		// What stands where they go, and then the first file; the second takes its time.
		for (let turn = 0; turn < 2; turn += 1) {
			await vi.advanceTimersByTimeAsync(0);
			harness.port.flush();
		}
		await vi.advanceTimersByTimeAsync(900);
		const [card] = harness.cards;
		expect(card).toMatchObject({ buttons: ['Cancel'], message: 'Copying 3 resources' });
		card?.settle({ index: 0, kind: 'chosen' });
		await harness.answered(done);
		expect(card?.signal?.aborted).toBe(true);
		expect(harness.cards).toHaveLength(1);
		expect(await harness.read('/w/into/a.txt', '/w/into/b.txt', '/w/into/c.txt')).toEqual([
			'new a',
			null,
			null,
		]);
		expect(harness.elements.map((element) => element.label)).toEqual(['Import a.txt']);
	});

	it('go on past a file that changed or went before it was read', async () => {
		const harness = await createExplorerFiles(['/w/into/']);
		await harness.answered(
			harness.imports.drop(
				incoming({ 'a.txt': 'new a', 'b.txt': null, 'c.txt': 'new c' }),
				explorerItem('/w/into/'),
				ELSEWHERE,
			),
		);
		expect(await harness.read('/w/into/a.txt', '/w/into/b.txt', '/w/into/c.txt')).toEqual([
			'new a',
			null,
			'new c',
		]);
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'The dropped file could not be accessed for import.',
		]);
		expect(harness.elements.map((element) => element.label)).toEqual(['Import 2 resources']);
	});

	it('say once that the folder they go into went, and leave nothing to undo', async () => {
		const harness = await createExplorerFiles(['/w/into/']);
		vi.useFakeTimers();
		const done = harness.imports.drop(
			incoming({ 'a.txt': 'new a', 'b.txt': 'new b' }),
			explorerItem('/w/into/'),
			ELSEWHERE,
		);
		await vi.advanceTimersByTimeAsync(0);
		harness.port.flush();
		harness.port.remove('/w/into');
		await harness.answered(done);
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'Unable to copy “a.txt” (it does not exist)',
		]);
		expect(harness.elements).toEqual([]);
		expect(harness.opened).toEqual([]);
	});

	it('leave what the first of two drops brought', async () => {
		const harness = await createExplorerFiles(['/w/into/']);
		const drop = (text: string): Promise<void> =>
			harness.imports.drop(incoming({ 'a.txt': text }), explorerItem('/w/into/'), ELSEWHERE);
		await harness.answered(Promise.all([drop('first'), drop('second')]));
		expect(await harness.read('/w/into/a.txt')).toEqual(['first']);
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'Unable to copy “a.txt” (a file or folder with that name already exists)',
		]);
		expect(harness.elements).toHaveLength(1);
		expect(harness.opened).toEqual(['/w/into/a.txt']);
	});
});

describe('pastes of files copied outside Orchbee', () => {
	it('ask first, and then take the next free names where the focused row says', async () => {
		const harness = await createExplorerFiles(['/w/into/a.txt', '/w/into/lib/x.ts']);
		await harness.select('/w/into/a.txt');
		const items = incoming({
			'a.txt': 'new a',
			lib: [new OutsideEntry('y.ts', outsideFile('y.ts', 'new y'))],
		});
		const asked = 'Are you sure you want to paste the following 2 items?';
		const declined = harness.imports.paste(items, ELSEWHERE);
		expect(await harness.answer('cancel')).toBe(asked);
		await harness.answered(declined);
		expect(harness.elements).toEqual([]);
		const pasted = harness.imports.paste(items, ELSEWHERE);
		expect(await harness.answer('primary')).toBe(asked);
		await harness.answered(pasted);
		expect(
			await harness.read('/w/into/a.txt', '/w/into/a copy.txt', '/w/into/lib copy/y.ts'),
		).toEqual(['text of /w/into/a.txt', 'new a', 'new y']);
		expect(harness.opened).toEqual([]);
		expect(harness.elements).toMatchObject([{ confirmBeforeUndo: true, label: 'Paste 2 files' }]);
		expect(harness.cards).toEqual([]);
	});

	it('put an item beside itself and refuse one that holds the focused row', async () => {
		const harness = await createExplorerFiles(['/w/lib/sub/x.ts']);
		const paste = async (source: string): Promise<void> => {
			const pasted = harness.imports.paste(incoming({ lib: [] }), Promise.resolve([source]));
			expect(await harness.answer('primary')).toBe('Are you sure you want to paste “lib”?');
			await harness.answered(pasted);
		};
		await harness.select('/w/lib/sub');
		await paste('/w/lib');
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'File to paste is an ancestor of the destination folder',
		]);
		expect(harness.elements).toEqual([]);
		await harness.select('/w/lib');
		await paste('/w/lib');
		expect(harness.elements.map(({ label }) => label)).toEqual(['Paste lib copy']);
	});
});
