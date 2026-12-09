import { execFile } from 'node:child_process';

import { z } from 'zod';

/** A tier read answers from the Server within seconds; this bounds one that hangs. */
const STATUS_DEADLINE_MILLISECONDS = 15_000;
/** The restart's successor has its own budget, and the wait for its endpoint follows it. */
const RESTART_DEADLINE_MILLISECONDS = 120_000;

const RestartTierSchema = z.looseObject({
	hosts: z
		.array(
			z.looseObject({
				moves: z.boolean().optional(),
				tier: z.string(),
			}),
		)
		.optional(),
	tier: z.string(),
});

type RestartTier = z.infer<typeof RestartTierSchema>;

const RestartTierDocumentSchema = z.looseObject({
	result: z.looseObject({
		server: z.looseObject({ restart: RestartTierSchema.optional() }),
	}),
	schema: z.literal('orchbee.status.server'),
});

const RestartDocumentSchema = z.looseObject({
	result: z.looseObject({ outcome: z.string(), reason: z.string().optional() }),
	schema: z.literal('orchbee.server.restart'),
});

/**
 * A restart the running Session refused with nothing changed: because it still runs a background
 * program its Worker would end, because a connected Client cannot come back to a new Server by
 * itself, or for another reason, such as another start or restart running.
 */
interface RestartRefused {
	readonly kind: 'refused';
	readonly reason: 'background-programs' | 'clients' | 'other';
}

/**
 * What the active version's Client did for a switch to it: `not-needed` when it joins the Session
 * and its restart tier asks for nothing, `restarted` when it restarted the Session's Server and
 * Worker, keeping every terminal, {@link RestartRefused} or `failed` when it could not, so the
 * update waits, or `host-required` when a Terminal Host must be replaced whose terminals that
 * version's Worker does not move, which no restart keeping its terminals can do: the person
 * confirms a restart of every terminal first. Terminals that a Worker could not move off an older
 * Host stay where they run and ask for nothing here.
 */
export type UpdateRestart =
	| 'failed'
	| 'host-required'
	| 'not-needed'
	| 'restarted'
	| RestartRefused;

/**
 * What a restart is asked for: whether the Client `joins` the Session at all, and whether the
 * Session's Server is known to run an older version than that Client (`sessionOlder`), which
 * restarts it whatever tier the store's active release gives it, since a window's version may run
 * before the store names it active.
 */
export interface UpdateRestartRequest {
	readonly joins: boolean;
	readonly sessionOlder: boolean;
}

/**
 * Decides and runs the Session restart a switch to the active version needs, through that version's
 * Client `executable`: the newer side reads the tier with `status server` and restarts with
 * `server restart`, as it also does when `request` says the Session runs an older version than that
 * Client.
 */
export async function restartForUpdate(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
	{ joins, sessionOlder }: UpdateRestartRequest,
): Promise<UpdateRestart> {
	const restart = await readRestart(executable, sessionArguments, environment);
	const hosts = restart?.hosts ?? [];
	if (hosts.some((host) => host.tier === 'required' && host.moves !== true)) return 'host-required';
	const tierAsks = restart?.tier === 'recommended' || restart?.tier === 'required';
	if (joins && !sessionOlder && !tierAsks) return 'not-needed';
	const outcome = await run(
		executable,
		[...sessionArguments, 'server', 'restart', '--format', 'json'],
		environment,
		RESTART_DEADLINE_MILLISECONDS,
	);
	const answer = RestartDocumentSchema.safeParse(outcome);
	if (!answer.success) return 'failed';
	const { outcome: ended, reason } = answer.data.result;
	if (ended === 'refused') return { kind: 'refused', reason: refusalReason(reason) };
	return ended === 'restarted' ? 'restarted' : 'failed';
}

/** The refusals a window words on their own; any other says only that the update waits. */
function refusalReason(reason: string | undefined): RestartRefused['reason'] {
	return reason === 'background-programs' || reason === 'clients' ? reason : 'other';
}

async function readRestart(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
): Promise<RestartTier | undefined> {
	const document = await run(
		executable,
		[...sessionArguments, 'status', 'server', '--format', 'json'],
		environment,
		STATUS_DEADLINE_MILLISECONDS,
	);
	const answer = RestartTierDocumentSchema.safeParse(document);
	return answer.success ? answer.data.result.server.restart : undefined;
}

/** Runs one command and parses its standard output as JSON; anything unreadable is `undefined`. */
function run(
	executable: string,
	args: readonly string[],
	environment: NodeJS.ProcessEnv,
	timeout: number,
): Promise<unknown> {
	return new Promise((resolve) => {
		execFile(
			executable,
			args,
			{ env: environment, timeout, windowsHide: true },
			(_error, stdout) => {
				try {
					resolve(JSON.parse(stdout));
				} catch {
					resolve(undefined);
				}
			},
		);
	});
}
