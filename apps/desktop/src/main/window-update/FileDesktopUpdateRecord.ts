import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { z } from 'zod';

import { writeStateRecordFile } from '../state-record';

const DESKTOP_UPDATE_RECORD_VERSION = 1;

const DesktopUpdateRecordSchema = z.strictObject({
	/** Fields a later release added, kept unread and written back unchanged. */
	extensions: z.record(z.string(), z.unknown()).optional(),
	/** The version whose window did not open; null once a window of it did. */
	failed: z.string().min(1).max(64).nullable(),
	version: z.literal(DESKTOP_UPDATE_RECORD_VERSION),
});

const VersionedRecordSchema = z.looseObject({ version: z.number().int() });

type DesktopUpdateRecord = z.infer<typeof DesktopUpdateRecordSchema>;

/**
 * `internal/state/desktop-update.json`, which only Desktop Main writes: the version whose window did
 * not open when Orchbee last switched to it. A macOS application and an AppImage stay at their own
 * version then, while the release store names that one active, so every opening would try it again.
 * A missing, unreadable, or malformed record names none; a newer version's record names none to this
 * version and is never rewritten.
 */
export class FileDesktopUpdateRecord {
	readonly #filePath: string;
	#newer = false;
	readonly #randomToken: () => string;
	/** The record as read once, or as last written. */
	#record: Promise<DesktopUpdateRecord | undefined> | undefined;

	constructor(filePath: string, randomToken: () => string = () => randomBytes(16).toString('hex')) {
		this.#filePath = path.resolve(filePath);
		this.#randomToken = randomToken;
	}

	/** The version whose window did not open, or null. */
	async readFailed(): Promise<string | null> {
		this.#record ??= this.#readRecord();
		return (await this.#record)?.failed ?? null;
	}

	/**
	 * Records `failed` where the record says otherwise; a failed write only loses it for later
	 * openings.
	 */
	async writeFailed(failed: string | null): Promise<void> {
		if ((await this.readFailed()) === failed) return;
		const record: DesktopUpdateRecord = {
			...(await this.#record),
			failed,
			version: DESKTOP_UPDATE_RECORD_VERSION,
		};
		this.#record = Promise.resolve(record);
		if (this.#newer) return;
		await writeStateRecordFile(
			this.#filePath,
			Buffer.from(`${JSON.stringify(record)}\n`, 'utf8'),
			this.#randomToken,
		).catch(() => undefined);
	}

	async #readRecord(): Promise<DesktopUpdateRecord | undefined> {
		let value: unknown;
		try {
			value = JSON.parse(await readFile(this.#filePath, 'utf8'));
		} catch {
			return undefined;
		}
		const record = DesktopUpdateRecordSchema.safeParse(value);
		if (record.success) return record.data;
		const versioned = VersionedRecordSchema.safeParse(value);
		if (versioned.success && versioned.data.version > DESKTOP_UPDATE_RECORD_VERSION) {
			this.#newer = true;
		}
		return undefined;
	}
}
