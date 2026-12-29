import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { electronGrantsFilePrivileges } from '../../electronGrantsFilePrivileges';
import { withdrawElectronFilePrivileges } from '../withdrawElectronFilePrivileges';

const SENTINEL = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX';
/** The fuses as Electron 45 lists them: its version, how many there are, and the state of each. */
const LIST = Buffer.concat([Buffer.from([1, 9]), Buffer.from('101100011')]);
/** Where the fuse for pages of files stands after the sentinel. */
const FUSE = LIST.length - 2;
const CHUNK = 4 * 1024 * 1024;

let folder = '';
beforeEach(async () => {
	folder = await mkdtemp(path.join(tmpdir(), 'orchbee-electron-fuses-'));
});
afterEach(() => rm(folder, { force: true, recursive: true }));

async function program(...parts: readonly Buffer[]): Promise<string> {
	const file = path.join(folder, 'program');
	await writeFile(file, Buffer.concat(parts));
	return file;
}

describe('the privileges of files in the Electron program', () => {
	it('turns only that fuse off, for each architecture and wherever the list stands', async () => {
		// The second list's sentinel stands across the border of two reads.
		const first = Buffer.concat([Buffer.alloc(100, 7), Buffer.from(SENTINEL), LIST]);
		const second = Buffer.concat([
			Buffer.alloc(CHUNK - first.length - 10, 7),
			Buffer.from(SENTINEL),
			LIST,
		]);
		const file = await program(first, second, Buffer.alloc(50, 7));
		const before = await readFile(file);
		expect(await electronGrantsFilePrivileges(file)).toBe(true);

		await withdrawElectronFilePrivileges(file);

		const expected = Buffer.from(before);
		expected[100 + SENTINEL.length + FUSE] = '0'.charCodeAt(0);
		expected[CHUNK - 10 + SENTINEL.length + FUSE] = '0'.charCodeAt(0);
		expect((await readFile(file)).equals(expected)).toBe(true);
		expect(await electronGrantsFilePrivileges(file)).toBe(false);
	});

	it.each([
		['holds none', 'no Electron fuses', Buffer.from('no fuses here')],
		[
			'lists them in another way',
			'in another way',
			Buffer.concat([Buffer.from(SENTINEL), Buffer.from([2]), LIST]),
		],
		[
			'has too few',
			'in another way',
			Buffer.concat([Buffer.from(SENTINEL), Buffer.from([1, 7]), LIST]),
		],
	])('leaves a program alone that %s', async (_name, message, content) => {
		const file = await program(content);

		await expect(electronGrantsFilePrivileges(file)).rejects.toThrow(message);
		await expect(withdrawElectronFilePrivileges(file)).rejects.toThrow(message);
		expect((await readFile(file)).equals(content)).toBe(true);
	});
});
