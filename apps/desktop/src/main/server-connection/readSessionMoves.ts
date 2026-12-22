import { execFile } from 'node:child_process';

import { z } from 'zod';

/** A read answers from the Server within seconds; this bounds one that hangs. */
const COMMAND_DEADLINE_MILLISECONDS = 15_000;

const SessionMovesDocumentSchema = z.looseObject({
	result: z.looseObject({
		server: z.looseObject({
			moves: z
				.looseObject({
					left: z
						.array(z.looseObject({ terminalId: z.string().regex(/^[0-9a-f]{32}$/u) }))
						.optional(),
					state: z.string().optional(),
					version: z.string().regex(/^[!-~]{1,64}$/u),
				})
				.optional(),
			state: z.string(),
		}),
	}),
	schema: z.literal('orchbee.status.server'),
});

/**
 * What a running Session's `status server` says about the product terminals that Terminal Hosts
 * older than its Server still run: null while it lists none, `running` while its Worker still moves
 * terminals off them, or `left` once moves of every one left failed for long, or none of them can
 * move, with the `terminalIds` left there and the oldest such Host's `version`. The Worker may still
 * move them later; a restart of those terminals moves them at once.
 */
export type SessionMoves =
	| { readonly kind: 'running' }
	| {
			readonly kind: 'left';
			readonly terminalIds: readonly string[];
			readonly version: string;
	  }
	| null;

/**
 * Reads the selected Session's moves through the Client `executable` with `status server`, which
 * never starts a Session; `undefined` when the answer cannot be read or the Session does not run.
 */
export function readSessionMoves(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
): Promise<SessionMoves | undefined> {
	return new Promise((resolve) => {
		execFile(
			executable,
			[...sessionArguments, 'status', 'server', '--format', 'json'],
			{ env: environment, timeout: COMMAND_DEADLINE_MILLISECONDS, windowsHide: true },
			(_error, stdout) => resolve(interpretSessionMoves(stdout)),
		);
	});
}

/**
 * A Server that lists no terminal left, or names no state for its moves, offers nothing to restart;
 * a state this window does not know reads as moves that still run.
 */
function interpretSessionMoves(stdout: string): SessionMoves | undefined {
	let document: unknown;
	try {
		document = JSON.parse(stdout);
	} catch {
		return undefined;
	}
	const answer = SessionMovesDocumentSchema.safeParse(document);
	if (!answer.success || answer.data.result.server.state !== 'running') return undefined;
	const moves = answer.data.result.server.moves;
	if (moves?.state === undefined) return null;
	if (moves.state !== 'stopped' && moves.state !== 'settled') return { kind: 'running' };
	const terminalIds = (moves.left ?? []).map((left) => left.terminalId);
	return terminalIds.length === 0 ? null : { kind: 'left', terminalIds, version: moves.version };
}
