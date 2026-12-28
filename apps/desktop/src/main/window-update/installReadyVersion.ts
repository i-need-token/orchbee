import { execFile } from 'node:child_process';

import { z } from 'zod';

/**
 * An install of a staged version verifies it in place and runs its completion within seconds, but
 * first waits for another writer's lock; this bounds one that hangs.
 */
const INSTALL_DEADLINE_MILLISECONDS = 300_000;

const InstallDocumentSchema = z.looseObject({
	result: z.looseObject({
		/** The window part, which names an error of its own once the runtime version is active. */
		desktop: z.looseObject({ error: z.null() }).optional(),
		error: z.null(),
	}),
	schema: z.literal('orchbee.install'),
});

/**
 * Installs the ready version `version` through the Client `executable` of the store's active
 * runtime version, with no download: `install <version> --format json` verifies the staged version
 * and activates it, runtime and window part. True once its `orchbee.install` answer names no
 * error for either; the store's watch then sees the version made active.
 */
export function installReadyVersion(
	executable: string,
	version: string,
	environment: NodeJS.ProcessEnv,
): Promise<boolean> {
	return new Promise((resolve) => {
		execFile(
			executable,
			['install', version, '--format', 'json'],
			{ env: environment, timeout: INSTALL_DEADLINE_MILLISECONDS, windowsHide: true },
			(_error, stdout) => {
				try {
					resolve(InstallDocumentSchema.safeParse(JSON.parse(stdout)).success);
				} catch {
					resolve(false);
				}
			},
		);
	});
}
