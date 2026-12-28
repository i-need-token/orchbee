import { lstat, open } from 'node:fs/promises';
import path from 'node:path';

import { DESKTOP_RELEASE_NOTES_MAXIMUM_BYTES } from '@orchbee/desktop-client-protocol';

import { isNewerProductVersion } from '../product-version';
import {
	parseReadyRecord,
	parseReleasePointer,
	type WindowStoreReading,
} from './window-update-offer';

/** Readers take no lock and read at most this much, as the command launcher does. */
const MAXIMUM_RECORD_BYTES = 16 * 1024;
const POINTER_FILE_NAME = 'active.json';
const READY_FILE_NAME = 'ready.json';
const NOTES_FILE_NAME = 'notes.json';
const VERSIONS_DIRECTORY = 'versions';

/**
 * What the window reads of the release store whose window store is `desktopRoot`, the store root's
 * `desktop` folder, for a window of version `ownVersion`: the active window version
 * `desktop\active.json` names, the active runtime version and held versions the store's
 * `active.json` names, with the version an opening of Orchbee last installed, whether
 * `desktop\versions\<ownVersion>` exists, and the ready version `ready.json` names. A ready version
 * counts, as the store's own reader counts it, only while it is higher than the active runtime
 * version, no fallback holds it back, and its runtime version folder exists, and here only while
 * its window version folder exists too. A record that is missing, larger than 16 KiB, not UTF-8, or
 * malformed names nothing. The release notes `notes.json` are the page's to read, up to their own
 * bound.
 */
export async function readReleaseStore(
	desktopRoot: string,
	ownVersion: string,
): Promise<WindowStoreReading> {
	const storeRoot = path.dirname(desktopRoot);
	const [windowPointer, runtimePointer, readyRecord, notes, holdsOwn] = await Promise.all([
		readRecord(path.join(desktopRoot, POINTER_FILE_NAME)),
		readRecord(path.join(storeRoot, POINTER_FILE_NAME)),
		readRecord(path.join(storeRoot, READY_FILE_NAME)),
		readRecord(path.join(storeRoot, NOTES_FILE_NAME), DESKTOP_RELEASE_NOTES_MAXIMUM_BYTES),
		isRealDirectory(path.join(desktopRoot, VERSIONS_DIRECTORY, ownVersion)),
	]);
	const runtime = runtimePointer === null ? null : parseReleasePointer(runtimePointer);
	const record = readyRecord === null ? null : parseReadyRecord(readyRecord);
	const held = runtime?.held ?? [];
	let ready: string | null = null;
	if (
		runtime !== null &&
		record?.window === true &&
		isNewerProductVersion(record.version, runtime.active) &&
		!held.includes(record.version)
	) {
		const [runtimeStaged, windowStaged] = await Promise.all([
			isRealDirectory(path.join(storeRoot, VERSIONS_DIRECTORY, record.version)),
			isRealDirectory(path.join(desktopRoot, VERSIONS_DIRECTORY, record.version)),
		]);
		if (runtimeStaged && windowStaged) ready = record.version;
	}
	return {
		activeRuntime: runtime?.active ?? null,
		activeWindow:
			windowPointer === null ? null : (parseReleasePointer(windowPointer)?.active ?? null),
		held,
		holdsOwn,
		installedOnOpening: runtime?.opening?.installed === true ? runtime.opening.version : null,
		notes,
		ready,
	};
}

/** The text of a store file, or null when it is missing, too large, unreadable, or not UTF-8. */
async function readRecord(file: string, maximum = MAXIMUM_RECORD_BYTES): Promise<string | null> {
	try {
		const handle = await open(file, 'r');
		try {
			const buffer = Buffer.alloc(maximum + 1);
			const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
			if (bytesRead > maximum) return null;
			return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead));
		} finally {
			await handle.close();
		}
	} catch {
		return null;
	}
}

/** Whether `folder` is a directory itself, not a link to one. */
async function isRealDirectory(folder: string): Promise<boolean> {
	try {
		return (await lstat(folder)).isDirectory();
	} catch {
		return false;
	}
}
