import { execFile } from 'node:child_process';

import { z } from 'zod';

import { isNewerProductVersion } from '../product-version';

/** A tier read answers from the Server within seconds; this bounds one that hangs. */
const STATUS_DEADLINE_MILLISECONDS = 15_000;
/** How long `server restart` waits for managed machines before it restarts anyway. */
const MACHINES_WAIT_MILLISECONDS = 300_000;
/** How often the machines' progress is read while the restart waits for them. */
const MACHINES_PERIOD_MILLISECONDS = 2_000;
/**
 * The restart's wait for managed machines, its own 150-second deadline, which covers its successor
 * and the wait for its endpoint, and a margin for the processes.
 */
const RESTART_DEADLINE_MILLISECONDS = MACHINES_WAIT_MILLISECONDS + 150_000 + 15_000;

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

const StatusDocumentSchema = z.looseObject({
	result: z.looseObject({
		clientVersion: z.string().optional(),
		server: z.looseObject({
			machineUpdates: z.looseObject({ pending: z.number().int().nonnegative() }).optional(),
			processes: z.array(z.looseObject({ role: z.string(), version: z.string() })).optional(),
			restart: RestartTierSchema.optional(),
		}),
	}),
	schema: z.literal('orchbee.status.server'),
});

/**
 * What the restart reads from `status server`: whether the Session's Server runs the reading
 * Client's version or a newer one, its tier, how many machines are still installing, and whether
 * `server restart` waits for them, which only a Server of another version than that Client makes
 * it do; a read that failed knows none of it.
 */
interface RestartStatus {
	readonly current: boolean;
	readonly pending: number | undefined;
	readonly restart: RestartTier | undefined;
	readonly waits: boolean;
}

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
 * and its restart tier asks for nothing, or when a Session known to run an older version already
 * runs that Client's version or a newer one, as another Client's update leaves it, `restarted`
 * when it restarted the Session's Server and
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
 * Client. While the restart first waits for managed machines to install the version, `onMachines`
 * hears how many still do whenever that changes, and 0 once none does or the restart settled.
 */
export async function restartForUpdate(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
	{ joins, sessionOlder }: UpdateRestartRequest,
	onMachines?: (pending: number) => void,
): Promise<UpdateRestart> {
	const { current, pending, restart, waits } = await readStatus(
		executable,
		sessionArguments,
		environment,
	);
	// The move of an older Session ends where the Session already moved; a restart would move a
	// newer one back.
	if (sessionOlder && current) return 'not-needed';
	const hosts = restart?.hosts ?? [];
	if (hosts.some((host) => host.tier === 'required' && host.moves !== true)) return 'host-required';
	const tierAsks = restart?.tier === 'recommended' || restart?.tier === 'required';
	if (joins && !sessionOlder && !tierAsks) return 'not-needed';
	const machines =
		onMachines !== undefined && waits && pending !== undefined && pending > 0
			? watchMachines(
					pending,
					async () => (await readStatus(executable, sessionArguments, environment)).pending,
					onMachines,
				)
			: undefined;
	const outcome = await run(
		executable,
		[...sessionArguments, 'server', 'restart', '--format', 'json'],
		environment,
		RESTART_DEADLINE_MILLISECONDS,
	);
	machines?.stop();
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

/** What `status server` names for the restart; a read that fails knows none of it. */
async function readStatus(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
): Promise<RestartStatus> {
	const document = await run(
		executable,
		[...sessionArguments, 'status', 'server', '--format', 'json'],
		environment,
		STATUS_DEADLINE_MILLISECONDS,
	);
	const answer = StatusDocumentSchema.safeParse(document);
	if (!answer.success) {
		return { current: false, pending: undefined, restart: undefined, waits: false };
	}
	const { clientVersion, server } = answer.data.result;
	const running = server.processes?.find((process) => process.role === 'server');
	const current =
		clientVersion !== undefined &&
		running !== undefined &&
		(running.version === clientVersion || isNewerProductVersion(running.version, clientVersion));
	const waits =
		clientVersion !== undefined && running !== undefined && running.version !== clientVersion;
	return { current, pending: server.machineUpdates?.pending ?? 0, restart: server.restart, waits };
}

/**
 * Reports `first`, the machines the restart waits for, then reads the count again every two
 * seconds and reports each change, for at most the restart's own wait; `stop`, once the restart
 * settled, reports 0 when any was still pending. A read that fails changes nothing.
 */
function watchMachines(
	first: number,
	read: () => Promise<number | undefined>,
	report: (pending: number) => void,
): { readonly stop: () => void } {
	let pending = first;
	let stopped = false;
	const began = Date.now();
	report(pending);
	const watch = async (): Promise<void> => {
		while (!stopped && pending > 0) {
			await new Promise((resolve) => setTimeout(resolve, MACHINES_PERIOD_MILLISECONDS));
			if (stopped) return;
			const next = Date.now() - began >= MACHINES_WAIT_MILLISECONDS ? 0 : await read();
			if (stopped || next === undefined || next === pending) continue;
			pending = next;
			report(pending);
		}
	};
	void watch();
	return {
		stop: () => {
			if (stopped) return;
			stopped = true;
			if (pending > 0) report(0);
		},
	};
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
