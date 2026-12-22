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
/**
 * How long a restart refused as `busy`, because another restart, a stop or a Worker replacement
 * runs in the Session, such as its Server's own move, is decided again before it waits for the
 * person: as long as one restart may take.
 */
const BUSY_WAIT_MILLISECONDS = RESTART_DEADLINE_MILLISECONDS;
/** How often a `busy` Session is read again. */
const BUSY_PERIOD_MILLISECONDS = 5_000;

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
 * `server restart` waits for them, which only a Server of another version than that Client makes it
 * do; a read that failed knows none of it.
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

/** The shared failure a Session too old to hand its terminals over answers a restart with. */
const SessionTooOldDocumentSchema = z.looseObject({
	failure: z.looseObject({
		details: z.looseObject({ reason: z.literal('session-too-old') }),
	}),
});

/**
 * A restart the running Session refused with nothing changed: because it still runs a background
 * program its Worker would end, because a connected Client cannot come back to a new Server by
 * itself, because another restart of it was still under way after the wait for it, or for another
 * reason.
 */
interface RestartRefused {
	readonly kind: 'refused';
	readonly reason: 'background-programs' | 'busy' | 'clients' | 'other';
}

/**
 * What a version's Client did for a switch to that version or a move onto it, decided on what
 * `status server` reads first: `not-needed` when the Session already runs that version or a newer
 * one, as another Client's update or the Server's own move leaves it, when no Session runs, or
 * when the Client joins the Session and its restart tier asks for nothing; `restarted` when it
 * restarted the Session's Server and Worker, keeping every terminal; {@link RestartRefused} or
 * `failed` when it could not, so the update waits; or `host-required` when no restart can keep the
 * terminals: a Terminal Host must be replaced whose terminals that version's Worker does not move,
 * every Host slot is taken by Hosts whose terminals no Keeper holds, or the Session is too old to
 * hand its terminals over. The person then confirms a restart of every terminal first. Terminals that
 * a Worker could not move off an older Host stay where they run and ask for nothing here.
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
 * Decides and runs the Session restart a switch to a version, or a move onto it, needs, through
 * that version's Client `executable`. It reads `status server` first: a Session that already runs
 * the version or a newer one needs nothing, so a restart never moves a newer one back. Otherwise
 * the newer side reads the tier and restarts with `server restart`, as it also does when `request`
 * says the Session runs an older version than that Client. A restart refused as `busy`, such as
 * while the Session's Server moves itself, is decided again from that first read every five
 * seconds, for as long as one restart may take. While the restart first waits for managed machines
 * to install the version, `onMachines` hears how many still do whenever that changes, and 0 once
 * none does or the restart settled.
 */
export async function restartForUpdate(
	executable: string,
	sessionArguments: readonly string[],
	environment: NodeJS.ProcessEnv,
	{ joins, sessionOlder }: UpdateRestartRequest,
	onMachines?: (pending: number) => void,
): Promise<UpdateRestart> {
	const waitsUntil = Date.now() + BUSY_WAIT_MILLISECONDS;
	for (;;) {
		const { current, pending, restart, waits } = await readStatus(
			executable,
			sessionArguments,
			environment,
		);
		if (current) return 'not-needed';
		const hosts = restart?.hosts ?? [];
		if (hosts.some((host) => host.tier === 'required' && host.moves !== true)) {
			return 'host-required';
		}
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
		const answer = restartAnswer(outcome);
		if (answer === 'busy') {
			if (Date.now() >= waitsUntil) return { kind: 'refused', reason: 'busy' };
			await new Promise((resolve) => setTimeout(resolve, BUSY_PERIOD_MILLISECONDS));
			continue;
		}
		if (answer !== 'unsettled') return answer;
		// How the restart ended is not known: what the Session runs now decides.
		const after = await readStatus(executable, sessionArguments, environment);
		return after.current ? 'not-needed' : 'failed';
	}
}

/**
 * Reads one `server restart` answer, or the shared failure a Session too old to hand its terminals
 * over answers with: `busy` for a restart to decide again, and `unsettled` when no answer says how
 * it ended, as when it failed, timed out or printed nothing. Every refusal is named by its reason;
 * one this window does not word waits as any other.
 */
function restartAnswer(outcome: unknown): UpdateRestart | 'busy' | 'unsettled' {
	if (SessionTooOldDocumentSchema.safeParse(outcome).success) return 'host-required';
	const answer = RestartDocumentSchema.safeParse(outcome);
	if (!answer.success) return 'unsettled';
	const { outcome: ended, reason } = answer.data.result;
	if (ended === 'restarted') return 'restarted';
	if (ended !== 'refused') return 'unsettled';
	switch (reason) {
		case 'not-running':
			return 'not-needed';
		case 'busy':
			return 'busy';
		case 'host':
		case 'hosts-full':
			return 'host-required';
		case 'background-programs':
		case 'clients':
			return { kind: 'refused', reason };
		default:
			return { kind: 'refused', reason: 'other' };
	}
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
		return {
			current: false,
			pending: undefined,
			restart: undefined,
			waits: false,
		};
	}
	const { clientVersion, server } = answer.data.result;
	const running = server.processes?.find((process) => process.role === 'server');
	const current =
		clientVersion !== undefined &&
		running !== undefined &&
		(running.version === clientVersion || isNewerProductVersion(running.version, clientVersion));
	const waits =
		clientVersion !== undefined && running !== undefined && running.version !== clientVersion;
	return {
		current,
		pending: server.machineUpdates?.pending ?? 0,
		restart: server.restart,
		waits,
	};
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
