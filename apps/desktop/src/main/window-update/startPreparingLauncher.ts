import { spawn } from 'node:child_process';

import { readLines } from '../process-lines';

/** What the macOS window launcher says once the new application is ready to take this one's place. */
const PREPARED = 'prepared';
/**
 * How long the launcher may take to copy the new application beside this one and check it: some
 * seconds from an SSD. Orchbee opens without one that takes longer.
 */
const PREPARE_DEADLINE_MILLISECONDS = 60_000;
const LINE_BOUND_BYTES = 256;

/**
 * Starts the macOS window launcher `program` detached and settles true once it is ready to replace
 * this window's application, which it does when this process ends: until then there is no window of
 * the new version, so one that says what Orchbee does stays. Settles false for a launcher that says
 * it is not ready, ends, or takes too long, and that one replaces nothing any more.
 */
export function startPreparingLauncher(
	program: string,
	argumentsList: readonly string[],
	workingDirectory: string,
): Promise<boolean> {
	return new Promise((resolve) => {
		const launcher = spawn(program, argumentsList, {
			cwd: workingDirectory,
			detached: true,
			env: process.env,
			stdio: ['ignore', 'pipe', 'ignore'],
		});
		const settle = (prepared: boolean): void => {
			clearTimeout(deadline);
			// A launcher that still copies then finds nobody to tell, and removes its copy.
			launcher.stdout.destroy();
			launcher.unref();
			resolve(prepared);
		};
		const deadline = setTimeout(() => settle(false), PREPARE_DEADLINE_MILLISECONDS);
		launcher.once('error', () => settle(false));
		launcher.once('exit', () => settle(false));
		readLines(
			launcher.stdout,
			LINE_BOUND_BYTES,
			(line) => {
				const prepared = line === PREPARED;
				// One that is not ready would start this version once more when this process ends.
				if (!prepared) launcher.kill();
				settle(prepared);
			},
			() => undefined,
		);
	});
}
