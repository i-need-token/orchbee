import { watch, type FSWatcher } from 'node:fs';
import path from 'node:path';

/** The files whose change may change what the window updates to, or says of it, in either folder. */
const RECORD_FILE_NAMES = new Set(['active.json', 'notes.json', 'ready.json']);

/**
 * Calls `onChange` whenever the release store's records may have changed: `desktop\active.json`,
 * and the store root's `active.json`, `ready.json` and `notes.json`, the root being the folder that
 * holds `desktopRoot`. Each is replaced by a rename, which ends a watch on the file itself, so
 * this watches both folders. Returns what ends the watch, or null when a folder cannot be watched
 * now, as before a macOS window's first start has made the window store. A watch that fails later
 * ends and calls `onError` once, so its owner can watch again.
 */
export function watchReleaseStore(
	desktopRoot: string,
	onChange: () => void,
	onError: () => void,
): (() => void) | null {
	const watchers: FSWatcher[] = [];
	let ended = false;
	const end = (): void => {
		ended = true;
		for (const watcher of watchers) watcher.close();
	};
	try {
		for (const folder of [desktopRoot, path.dirname(desktopRoot)]) {
			const watcher = watch(folder, { persistent: false }, (_event, fileName) => {
				if (fileName === null || RECORD_FILE_NAMES.has(fileName.toLowerCase())) onChange();
			});
			watchers.push(watcher);
			watcher.on('error', () => {
				if (ended) return;
				end();
				onError();
			});
		}
	} catch {
		end();
		return null;
	}
	return end;
}
