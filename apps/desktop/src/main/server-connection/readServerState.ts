import { execFile } from 'node:child_process';

import { interpretServerState, type ServerState } from './interpretServerState';

/** A read answers from the Server or the Session's record; this bounds one that hangs. */
const COMMAND_DEADLINE_MILLISECONDS = 10_000;

/** Reads the selected Session's state with `status server`, which never starts a Session. */
export function readServerState(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
): Promise<ServerState> {
	return new Promise((resolve) => {
		execFile(
			executable,
			[...sessionArguments, 'status', 'server', '--format', 'json'],
			{ env: environment, timeout: COMMAND_DEADLINE_MILLISECONDS, windowsHide: true },
			(_error, stdout) => resolve(interpretServerState(stdout)),
		);
	});
}
