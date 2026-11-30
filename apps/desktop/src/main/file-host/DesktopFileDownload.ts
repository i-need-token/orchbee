import { randomBytes } from 'node:crypto';
import { mkdir, open, rename, rmdir, unlink, type FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import type { DesktopDownloadFailure, DesktopDownloadStep } from '@orchbee/desktop-client-protocol';

import { admitsFileName } from './admitsFileName';

type Failure = DesktopDownloadFailure | null;

const FAILURES: Readonly<Partial<Record<string, DesktopDownloadFailure>>> = {
	EACCES: 'permission-denied',
	EBUSY: 'busy',
	EDQUOT: 'disk-full',
	EEXIST: 'exists',
	EINVAL: 'invalid-name',
	ENAMETOOLONG: 'invalid-name',
	ENOENT: 'not-found',
	ENOSPC: 'disk-full',
	EPERM: 'permission-denied',
	EROFS: 'read-only',
};
/** How often a move is tried while another program, such as a virus scanner, reads the new file. */
const MOVE_ATTEMPTS = 10;
const MOVE_RETRY_MILLISECONDS = 100;

function errorCode(error: unknown): string {
	return error instanceof Error && 'code' in error ? String(error.code) : '';
}

function isInUse(error: unknown): boolean {
	return process.platform === 'win32' && ['EACCES', 'EBUSY', 'EPERM'].includes(errorCode(error));
}

async function moveOnto(from: string, to: string): Promise<void> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			await rename(from, to);
			return;
		} catch (error) {
			if (attempt === MOVE_ATTEMPTS || !isInUse(error)) throw error;
			await delay(attempt * MOVE_RETRY_MILLISECONDS);
		}
	}
}

/**
 * One item of another machine on its way to the path the person chose for it. A file is written beside
 * that path and moved onto it once it is whole, replacing the file the dialog asked about. A folder is
 * made at it, and never joins one that stands there. Names come from the other machine, so each has to
 * be one a folder of this system holds. The steps run in their order, and a download that does not
 * finish takes back all it made.
 */
export class DesktopFileDownload {
	/** The files it writes now. */
	readonly #files = new Map<number, { readonly handle: FileHandle; readonly path: string }>();
	/** What it made, in order, and whether each is a folder. */
	readonly #made = new Map<string, boolean>();
	#over = false;
	/** Where an item that is one file is written until it is whole. */
	#partial: string | null = null;
	#steps: Promise<unknown> = Promise.resolve();
	readonly #target: string;

	constructor(target: string) {
		this.#target = target;
	}

	/** Takes a step once those before it ran; null once it did, or why it could not. */
	step(step: DesktopDownloadStep): Promise<Failure> {
		const result = this.#steps.then(async (): Promise<Failure> => {
			if (this.#over) return 'cancelled';
			try {
				return await this.#run(step);
			} catch (error) {
				return FAILURES[errorCode(error)] ?? 'failed';
			}
		});
		this.#steps = result;
		return result;
	}

	/** Ends a download that did not finish, after the step it runs, and takes back what it made. */
	cancel(): Promise<void> {
		if (this.#over) return Promise.resolve();
		this.#over = true;
		const ended = this.#steps.then(() => this.#takeBack());
		this.#steps = ended;
		return ended;
	}

	async #run(step: DesktopDownloadStep): Promise<Failure> {
		switch (step.kind) {
			case 'folder': {
				const path = this.#path(step.names);
				if (path === null) return 'invalid-name';
				await mkdir(path);
				this.#made.set(path, true);
				return null;
			}
			case 'file': {
				const path = this.#path(step.names);
				if (path === null) return 'invalid-name';
				if (this.#files.has(step.file)) return 'failed';
				const single = step.names.length === 0;
				const written = single
					? join(dirname(path), `.${randomBytes(8).toString('hex')}.orchbee-download`)
					: path;
				const handle = await open(written, 'wx');
				this.#files.set(step.file, { handle, path: written });
				this.#made.set(written, false);
				if (single) this.#partial = written;
				return null;
			}
			case 'data': {
				const file = this.#files.get(step.file);
				if (file === undefined) return 'failed';
				await file.handle.appendFile(step.data);
				return null;
			}
			case 'drop':
			case 'end': {
				const file = this.#files.get(step.file);
				if (file === undefined) return 'failed';
				this.#files.delete(step.file);
				await file.handle.close();
				if (step.kind === 'drop') {
					await unlink(file.path);
					this.#made.delete(file.path);
				}
				return null;
			}
			case 'finish': {
				if (this.#files.size > 0) return 'failed';
				if (this.#partial !== null) await moveOnto(this.#partial, this.#target);
				this.#over = true;
				return null;
			}
		}
	}

	/** Where names below the item lie; null when a folder of this system cannot hold one. */
	#path(names: readonly string[]): string | null {
		return names.every(admitsFileName) ? join(this.#target, ...names) : null;
	}

	/** Removes what it made, the last first; a folder something else went into stays. */
	async #takeBack(): Promise<void> {
		for (const { handle } of this.#files.values()) await handle.close().catch(() => undefined);
		this.#files.clear();
		for (const [path, directory] of [...this.#made].reverse()) {
			await (directory ? rmdir(path) : unlink(path)).catch(() => undefined);
		}
		this.#made.clear();
	}
}
