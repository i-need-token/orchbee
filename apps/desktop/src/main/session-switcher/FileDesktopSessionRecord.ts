import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { DesktopSessionNameSchema } from '@orchbee/desktop-client-protocol';
import { z } from 'zod';

import { writeStateRecordFile } from '../state-record';

const DESKTOP_SESSION_RECORD_VERSION = 1;

const DesktopSessionRecordSchema = z.strictObject({
	/** Fields a later release added, kept unread and written back unchanged. */
	extensions: z.record(z.string(), z.unknown()).optional(),
	session: DesktopSessionNameSchema,
	version: z.literal(DESKTOP_SESSION_RECORD_VERSION),
});

const VersionedRecordSchema = z.looseObject({ version: z.number().int() });

type DesktopSessionRecordExtensions = z.infer<typeof DesktopSessionRecordSchema>['extensions'];

/**
 * `internal/state/desktop-session.json`, which only Desktop Main writes: the Session the window last
 * showed, which the next launch opens again. A missing, unreadable, or malformed record names none,
 * so the window opens its distribution's Session. A newer version's record names none to this
 * version and is never rewritten.
 */
export class FileDesktopSessionRecord {
	#extensions: DesktopSessionRecordExtensions;
	readonly #filePath: string;
	#newer = false;
	readonly #randomToken: () => string;
	/** The reading every write waits for, which tells a newer record and its extensions. */
	#read: Promise<string | undefined> | undefined;
	/** The writes in order, so the record keeps the last switch. */
	#writes: Promise<void> = Promise.resolve();

	constructor(filePath: string, randomToken: () => string = () => randomBytes(16).toString('hex')) {
		this.#filePath = path.resolve(filePath);
		this.#randomToken = randomToken;
	}

	/** The Session the window last showed, read once; undefined without a record this version reads. */
	read(): Promise<string | undefined> {
		this.#read ??= this.#readRecord();
		return this.#read;
	}

	/** Records `session` as the one the window shows; a failed write only loses it for a later launch. */
	write(session: string): Promise<void> {
		this.#writes = this.#writes.then(async () => {
			await this.read();
			if (this.#newer) return;
			const record = {
				...(this.#extensions === undefined ? {} : { extensions: this.#extensions }),
				session,
				version: DESKTOP_SESSION_RECORD_VERSION,
			};
			await writeStateRecordFile(
				this.#filePath,
				Buffer.from(`${JSON.stringify(record)}\n`, 'utf8'),
				this.#randomToken,
			).catch(() => undefined);
		});
		return this.#writes;
	}

	async #readRecord(): Promise<string | undefined> {
		let value: unknown;
		try {
			value = JSON.parse(await readFile(this.#filePath, 'utf8'));
		} catch {
			return undefined;
		}
		const record = DesktopSessionRecordSchema.safeParse(value);
		if (record.success) {
			this.#extensions = record.data.extensions;
			return record.data.session;
		}
		const versioned = VersionedRecordSchema.safeParse(value);
		if (versioned.success && versioned.data.version > DESKTOP_SESSION_RECORD_VERSION) {
			this.#newer = true;
		}
		return undefined;
	}
}
