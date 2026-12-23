import { execFile } from 'node:child_process';

import type { DesktopStarHintRendererMessage } from '@orchbee/desktop-client-protocol';

// Cross-runtime contract: the bundled Client's hidden helper, permanent under this name.
const STAR_HINT_HELPER = '--star-hint';
/** A step reads and writes one small file; this only bounds a Client that stopped answering. */
const HELPER_DEADLINE_MILLISECONDS = 15_000;

/**
 * Runs one step of the one-time hint for a star through the bundled Client `executable`, which keeps
 * the record this computer's TUIs share. Any failure answers false, so no hint shows.
 */
export function runStarHintStep(
	executable: string,
	environment: NodeJS.ProcessEnv,
	step: DesktopStarHintRendererMessage['step'],
): Promise<boolean> {
	return new Promise((resolve) => {
		execFile(
			executable,
			[STAR_HINT_HELPER, step],
			{ env: environment, timeout: HELPER_DEADLINE_MILLISECONDS, windowsHide: true },
			(error, stdout) => resolve(error === null && stdout.trim() === 'true'),
		);
	});
}
