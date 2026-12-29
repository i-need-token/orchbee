import { fileURLToPath } from 'node:url';

import { shell } from 'electron';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { keptFileAddress, opensFileOutside } from './page-files';

/** Opens the file at `address` in the person's own program for it, as their browser for a page. */
export async function openFileOutside(
	address: string,
	recordEvent: DesktopDiagnosticRecorder,
): Promise<void> {
	const kept = keptFileAddress(address);
	if (kept === undefined || !opensFileOutside(kept)) return;
	try {
		if ((await shell.openPath(fileURLToPath(kept))) === '') return;
	} catch {
		// Its path is not UTF-8, which Node.js writes no path for.
	}
	recordEvent('warning', 'web-page-file-open-failed');
}
