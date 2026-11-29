import { filePathKey } from '../../file-session';
import type { ExplorerCopiedFiles } from '../types/explorer-file-operations';

const CUT_KEYS = new WeakMap<ExplorerCopiedFiles, ReadonlySet<string>>();

/**
 * The keys of the rows a cut dims on a machine, as VS Code dims each item it cut but not what a cut
 * folder holds; null while nothing there is cut.
 */
export function explorerCutKeys(
	copied: ExplorerCopiedFiles | null,
	machine: string,
): ReadonlySet<string> | null {
	if (copied === null || !copied.cut || copied.machine !== machine) return null;
	let keys = CUT_KEYS.get(copied);
	if (keys === undefined) {
		keys = new Set(copied.paths.map((path) => filePathKey(path, copied.rules)));
		CUT_KEYS.set(copied, keys);
	}
	return keys;
}
