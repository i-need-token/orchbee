import { execFile } from 'node:child_process';

import { z } from 'zod';

/** A read answers from the Server within seconds; this bounds one that hangs. */
const COMMAND_DEADLINE_MILLISECONDS = 15_000;

const SessionVersionDocumentSchema = z.looseObject({
	result: z.looseObject({
		server: z.looseObject({
			processes: z.array(z.looseObject({ role: z.string(), version: z.string() })).optional(),
			state: z.string(),
		}),
	}),
	schema: z.literal('orchbee.status.server'),
});

/**
 * The version the selected Session's Server runs, as `status server` through the Client
 * `executable` names it, which never starts a Session; `undefined` when the answer cannot be read
 * or no Server runs.
 */
export function readSessionVersion(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
): Promise<string | undefined> {
	return new Promise((resolve) => {
		execFile(
			executable,
			[...sessionArguments, 'status', 'server', '--format', 'json'],
			{ env: environment, timeout: COMMAND_DEADLINE_MILLISECONDS, windowsHide: true },
			(_error, stdout) => resolve(interpretSessionVersion(stdout)),
		);
	});
}

function interpretSessionVersion(stdout: string): string | undefined {
	let document: unknown;
	try {
		document = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	const answer = SessionVersionDocumentSchema.safeParse(document);
	if (!answer.success || answer.data.result.server.state !== 'running') return undefined;
	return answer.data.result.server.processes?.find((process) => process.role === 'server')?.version;
}
