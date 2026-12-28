import { execFile } from 'node:child_process';

import { z } from 'zod';

import { readLines } from '../process-lines';

const INSTALL_ON_OPENING = '--install-on-opening';
/**
 * The helper bounds itself: thirty seconds until it has verified everything and sixty to activate
 * it (`apps/orchbee/src/cli/update/opening.rs`). This ends one that hangs, so Orchbee opens anyway.
 */
const HELPER_DEADLINE_MILLISECONDS = 100_000;
const RECORD_BOUND_BYTES = 4 * 1024;

const OpeningDocumentSchema = z.looseObject({
	result: z.looseObject({ opens: z.string().nullable() }),
	schema: z.literal('orchbee.opening'),
});

const InstallRecordSchema = z.looseObject({
	phase: z.literal('install'),
	schema: z.literal('orchbee.update.progress'),
});

/**
 * Runs the opening helper through this window's own Client `executable`: it installs the version
 * that waits in the release store, with no download, where an opening of Orchbee may, and `begun`
 * hears that it does. Resolves the version the opening goes on with, or null where this window
 * opens as it is, a helper that fails or hangs included.
 */
export function installOnOpening(
	executable: string,
	environment: NodeJS.ProcessEnv,
	begun: () => void,
): Promise<string | null> {
	return new Promise((resolve) => {
		const helper = execFile(
			executable,
			[INSTALL_ON_OPENING],
			{ encoding: 'buffer', env: environment, windowsHide: true },
			(_error, stdout) => {
				clearTimeout(deadline);
				const answer = OpeningDocumentSchema.safeParse(parseJson(stdout.toString('utf8')));
				resolve(answer.success ? answer.data.result.opens : null);
			},
		);
		const deadline = setTimeout(() => {
			helper.kill('SIGKILL');
			resolve(null);
		}, HELPER_DEADLINE_MILLISECONDS);
		if (helper.stderr === null) return;
		readLines(
			helper.stderr,
			RECORD_BOUND_BYTES,
			(line) => {
				if (InstallRecordSchema.safeParse(parseJson(line)).success) begun();
			},
			() => undefined,
		);
	});
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
