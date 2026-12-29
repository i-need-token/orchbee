import { open, type FileHandle } from 'node:fs/promises';
import path from 'node:path';

/**
 * Electron's `grant_file_protocol_extra_privileges` fuse, a byte of its program that is on as
 * Electron ships it: it lets the script of a page loaded over `file:` read every other file, as no
 * browser does. Orchbee opens files as pages, so its shells have the fuse off.
 */

/** What stands before the fuses in the program, as Electron's `build/fuses/build.py` writes it. */
const SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'latin1');
/** The version of the fuses' list, then how many there are, then one character for each. */
const LIST_HEAD_BYTES = 2;
const LIST_VERSION = 1;
const FILE_PRIVILEGES_INDEX = 7;
const ON = 0x31;
const OFF = 0x30;
const CHUNK_BYTES = 4 * 1024 * 1024;

/** The program that holds Electron's own code, for the application that runs as `executable`. */
export function electronProgramPath(executable: string, platform: NodeJS.Platform): string {
	return platform === 'darwin'
		? path.join(
				path.dirname(path.dirname(executable)),
				'Frameworks',
				'Electron Framework.framework',
				'Versions',
				'A',
				'Electron Framework',
			)
		: executable;
}

/** Where every fuse's list begins in `program`: once for each architecture it holds. */
async function fuseLists(program: FileHandle): Promise<readonly number[]> {
	const { size } = await program.stat();
	const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
	const lists: number[] = [];
	// Each chunk begins within the one before, so that a sentinel across their border is found.
	for (let start = 0; start < size; start += CHUNK_BYTES - SENTINEL.length + 1) {
		const { bytesRead } = await program.read(chunk, 0, CHUNK_BYTES, start);
		const read = chunk.subarray(0, bytesRead);
		for (let at = read.indexOf(SENTINEL); at !== -1; at = read.indexOf(SENTINEL, at + 1)) {
			lists.push(start + at + SENTINEL.length);
		}
	}
	return lists;
}

/** Where the fuse's byte stands in each list of `program`, and whether it is on there. */
async function filePrivileges(
	program: FileHandle,
): Promise<readonly { readonly on: boolean; readonly position: number }[]> {
	const lists = await fuseLists(program);
	const fuses = await Promise.all(
		lists.map(async (list) => {
			const bytes = Buffer.alloc(LIST_HEAD_BYTES + FILE_PRIVILEGES_INDEX + 1);
			await program.read(bytes, 0, bytes.length, list);
			const state = bytes[LIST_HEAD_BYTES + FILE_PRIVILEGES_INDEX];
			if (
				bytes[0] !== LIST_VERSION ||
				(bytes[1] ?? 0) <= FILE_PRIVILEGES_INDEX ||
				(state !== ON && state !== OFF)
			) {
				throw new Error(
					'Electron lists its fuses in another way than this version of Orchbee reads.',
				);
			}
			return { on: state === ON, position: list + LIST_HEAD_BYTES + FILE_PRIVILEGES_INDEX };
		}),
	);
	if (fuses.length === 0) throw new Error('The program holds no Electron fuses.');
	return fuses;
}

/** Whether a page loaded over `file:` may read other files in the Electron program at `program`. */
export async function electronGrantsFilePrivileges(program: string): Promise<boolean> {
	const file = await open(program, 'r');
	try {
		return (await filePrivileges(file)).some((fuse) => fuse.on);
	} finally {
		await file.close();
	}
}

/**
 * Turns the fuse off in the Electron program at `program`, a copy of Orchbee's own that nothing runs
 * or has signed yet.
 */
export async function withdrawElectronFilePrivileges(program: string): Promise<void> {
	const file = await open(program, 'r+');
	try {
		for (const { on, position } of await filePrivileges(file)) {
			if (on) await file.write(Buffer.from([OFF]), 0, 1, position);
		}
	} finally {
		await file.close();
	}
}
