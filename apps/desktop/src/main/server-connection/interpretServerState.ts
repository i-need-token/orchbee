import { z } from 'zod';

const ServerStatusDocumentSchema = z.looseObject({
	result: z.looseObject({
		server: z.looseObject({
			interrupted: z.boolean().optional().catch(undefined),
			movedTo: z.string().optional(),
			processes: z
				.array(z.looseObject({ role: z.string(), state: z.string() }))
				.optional()
				.catch(undefined),
			state: z.string(),
		}),
	}),
	schema: z.literal('orchbee.status.server'),
});

/**
 * What `status server` says of the selected Session: `running` when a Server serves it, `ending`
 * when its Server still answers but takes no Client any more, `moved` when the automatic update
 * ended it to run a newer installed version, which the next start runs, `interrupted` when its Server
 * ended without a stop while its programs run on, which the next start adopts, `absent` when no
 * Server runs otherwise, and `unknown` for an answer that cannot be read, which a Client gives for a
 * Session too old for it.
 */
export type ServerState = 'absent' | 'ending' | 'interrupted' | 'moved' | 'running' | 'unknown';

/**
 * Reads `status server --format json`. The document says `running` for every Server that answers; an
 * ending one answers until its last moment, and only its own entry in the process list says so.
 */
export function interpretServerState(stdout: string): ServerState {
	let document: unknown;
	try {
		document = JSON.parse(stdout);
	} catch {
		return 'unknown';
	}
	const answer = ServerStatusDocumentSchema.safeParse(document);
	if (!answer.success) return 'unknown';
	const { interrupted, movedTo, processes, state } = answer.data.result.server;
	if (state === 'running') {
		const server = processes?.find(({ role }) => role === 'server');
		return server?.state === 'draining' || server?.state === 'stopping' ? 'ending' : 'running';
	}
	if (state !== 'not-running') return 'unknown';
	if (movedTo !== undefined) return 'moved';
	return interrupted === true ? 'interrupted' : 'absent';
}
