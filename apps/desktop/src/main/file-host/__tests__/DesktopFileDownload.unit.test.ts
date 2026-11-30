import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DesktopFileDownload } from '../DesktopFileDownload';

const bytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

let folder = '';
beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), 'orchbee-download-'));
});
afterEach(() => rm(folder, { force: true, recursive: true }));

/** Every file below the folder by its path, with its content; null for a folder. */
async function kept(): Promise<Readonly<Record<string, string | null>>> {
	const entries = await readdir(folder, { recursive: true, withFileTypes: true });
	const found: Record<string, string | null> = {};
	for (const entry of entries) {
		const path = join(entry.parentPath, entry.name);
		const below = path.slice(folder.length + 1).replaceAll('\\', '/');
		found[below] = entry.isDirectory() ? null : await readFile(path, 'utf8');
	}
	return found;
}

describe('DesktopFileDownload', () => {
	it('replaces a file only once the new one is whole', async () => {
		await writeFile(join(folder, 'notes.txt'), 'old');
		const left = new DesktopFileDownload(join(folder, 'notes.txt'));
		expect(await left.step({ file: 1, kind: 'file', names: [] })).toBeNull();
		expect(await left.step({ data: bytes('ne'), file: 1, kind: 'data' })).toBeNull();
		expect((await kept())['notes.txt']).toBe('old');
		await left.cancel();
		expect(await kept()).toEqual({ 'notes.txt': 'old' });
		expect(await left.step({ data: bytes('w'), file: 1, kind: 'data' })).toBe('cancelled');

		const whole = new DesktopFileDownload(join(folder, 'notes.txt'));
		expect(
			await Promise.all([
				whole.step({ file: 1, kind: 'file', names: [] }),
				whole.step({ data: bytes('ne'), file: 1, kind: 'data' }),
				whole.step({ data: bytes('w'), file: 1, kind: 'data' }),
				whole.step({ file: 1, kind: 'end' }),
				whole.step({ kind: 'finish' }),
			]),
		).toEqual([null, null, null, null, null]);
		await whole.cancel();
		expect(await kept()).toEqual({ 'notes.txt': 'new' });
	});

	it('never joins a folder, and takes back only what it made', async () => {
		const taken = new DesktopFileDownload(folder);
		expect(await taken.step({ kind: 'folder', names: [] })).toBe('exists');

		const download = new DesktopFileDownload(join(folder, 'lib'));
		await download.step({ kind: 'folder', names: [] });
		await download.step({ kind: 'folder', names: ['a'] });
		await download.step({ kind: 'folder', names: ['b'] });
		await download.step({ file: 1, kind: 'file', names: ['a', 'whole'] });
		await download.step({ file: 2, kind: 'file', names: ['b', 'part'] });
		await download.step({ file: 3, kind: 'file', names: ['b', 'dropped'] });
		await download.step({ file: 1, kind: 'end' });
		await download.step({ file: 3, kind: 'drop' });
		expect(await kept()).toEqual({
			lib: null,
			'lib/a': null,
			'lib/a/whole': '',
			'lib/b': null,
			'lib/b/part': '',
		});
		expect(await download.step({ kind: 'finish' })).toBe('failed');
		await writeFile(join(folder, 'lib', 'b', 'own'), 'mine');
		await download.cancel();
		expect(await kept()).toEqual({ lib: null, 'lib/b': null, 'lib/b/own': 'mine' });
	});

	it('writes nowhere but below its place', async () => {
		await mkdir(join(folder, 'in'));
		const download = new DesktopFileDownload(join(folder, 'in', 'lib'));
		await download.step({ kind: 'folder', names: [] });
		const refused = ['..', '.', '', 'a/b', '../b', 'a\0b'];
		if (process.platform === 'win32') {
			refused.push('..\\b', 'C:', 'b:stream', 'nul', 'COM1.txt', 'b.', 'b ', 'b?');
		}
		const answers = await Promise.all(
			refused.flatMap((name, file) => [
				download.step({ kind: 'folder', names: [name] }),
				download.step({ file: file + 1, kind: 'file', names: [name, 'b'] }),
			]),
		);
		expect(answers).toEqual(answers.map(() => 'invalid-name'));
		expect(await kept()).toEqual({ in: null, 'in/lib': null });
	});
});
