import { accountKey } from '../components/workbench-usage-page/model/usage-table';
import type {
	LimitsAccount,
	LimitsAgents,
	LimitsAsking,
	LimitsRefusal,
	MachineLimits,
	WorkbenchLimits,
	WorkbenchLimitsSnapshot,
} from '../types/workbench-limits';
import type { WorkbenchPlacement, WorkbenchUsage } from '../types/workbench-usage';

/** The computer the Session runs on, whose answers name every machine that can be asked. */
const HERE = 'local';
/** How far apart two looks are at least, in milliseconds. */
const LOOKS_APART = 15_000;
/** How long an Agent takes to write down what its last answer told it, in milliseconds. */
const WRITES_FOR = 1_500;
/** How far apart the looks are during a long turn, whose Agent says nothing else, in milliseconds. */
const WORKS_FOR = 60_000;
/** How long an open Codex was told nothing new before it is asked by itself, in milliseconds. */
const QUIET_FOR = 10 * 60_000;
/** How long it is left alone after it could not say, in milliseconds. */
const LEFT_FOR = 60 * 60_000;
/**
 * How long the window is back in sight, or the computer awake, before it is asked by itself, in
 * milliseconds. An open Codex renews the sign-in that both use within that time, and two that renew
 * it at once can lose it.
 */
const SETTLES_FOR = 2 * 60_000;
const CODEX = 'codex';

/**
 * Follows what the machines know of the accounts' limits while the window is in sight. A machine
 * answers from what its Agents wrote down, so no company is asked and no Agent is started. That
 * takes a press of the person's, which runs the Agent's own command once.
 *
 * What was written down says nothing of an account that is in use on another device. So a Codex that
 * is open here, but was told nothing new for a while, is asked without a press. While none is open,
 * nothing is.
 */
export class WorkbenchLimitsWatch implements WorkbenchLimits {
	readonly #usage: Pick<WorkbenchUsage, 'ask'>;
	readonly #listeners = new Set<() => void>();
	/** The machines whose answer is under way. */
	readonly #asked = new Set<WorkbenchPlacement>();
	/** Since when no Codex began or ended anything, on each machine where one is open. */
	#codex: ReadonlyMap<string, number> = new Map();
	/** Before when no account is asked without a press, by the keys of the accounts. */
	readonly #left = new Map<string, number>();
	/** The Agents' own commands that run, by the keys of the accounts. */
	readonly #runs = new Map<string, Promise<LimitsRefusal | null>>();
	/** A question goes on until its answer, whether the window is in sight or not. */
	readonly #signal = new AbortController().signal;
	/** Since when the window is in sight and the computer awake. */
	#awake = 0;
	#due = 0;
	#inSight = false;
	#lookedAt = 0;
	#snapshot: WorkbenchLimitsSnapshot = { asked: new Map(), machines: [] };
	#timer: ReturnType<typeof setTimeout> | null = null;
	#working = false;

	constructor(usage: Pick<WorkbenchUsage, 'ask'>) {
		this.#usage = usage;
	}

	readonly getSnapshot = (): WorkbenchLimitsSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Looks while the window is `inSight`, first as it comes there. */
	readonly show = (inSight: boolean): void => {
		if (this.#inSight === inSight) return;
		this.#inSight = inSight;
		if (inSight) {
			this.#awake = Date.now();
			this.#plan(0);
		} else this.#rest();
	};

	/** An Agent began or ended something, or the window is used again. */
	readonly hear = ({ codex, working }: LimitsAgents): void => {
		const now = Date.now();
		const since = this.#codex;
		this.#codex = new Map(
			[...codex].map(([machine, told]) => [machine, told ?? since.get(machine) ?? now]),
		);
		this.#working = working;
		this.#plan(WRITES_FOR);
	};

	readonly look = (): void => this.#plan(0);

	readonly ask = (machine: WorkbenchPlacement, account: LimitsAccount): void => {
		const key = accountKey(machine, account);
		if (this.#snapshot.asked.get(key)?.kind === 'asking') return;
		this.#say(key, { kind: 'asking' });
		void this.#run(key, machine, account).then((refused) => this.#say(key, refused));
	};

	/** Looks in `delay` milliseconds, or as soon after that as the last look allows. */
	#plan(delay: number): void {
		if (!this.#inSight) return;
		const due = Math.max(Date.now() + delay, this.#lookedAt + LOOKS_APART);
		if (this.#timer !== null) {
			if (this.#due <= due) return;
			clearTimeout(this.#timer);
		}
		this.#due = due;
		this.#timer = setTimeout(this.#readAll, due - Date.now());
	}

	#rest(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
	}

	readonly #readAll = (): void => {
		this.#timer = null;
		this.#lookedAt = Date.now();
		// Only a sleep of the computer makes a look this late.
		if (this.#lookedAt - this.#due > LOOKS_APART) this.#awake = this.#lookedAt;
		void this.#read(HERE);
		if (this.#working) this.#plan(WORKS_FOR);
	};

	async #read(machine: WorkbenchPlacement): Promise<void> {
		if (this.#asked.has(machine)) return;
		this.#asked.add(machine);
		const known = this.#limitsOf(machine)?.report.version;
		const outcome = await this.#usage
			.ask(machine, { kind: 'limits', ...(known !== undefined && { known }) }, this.#signal)
			.catch(() => null);
		this.#asked.delete(machine);
		if (machine === HERE) {
			for (const other of outcome?.machines ?? []) if (other !== HERE) void this.#read(other);
			// The Session was not ready yet, as may be when the window opens.
			if (outcome === null && known === undefined) this.#plan(LOOKS_APART);
		}
		if (outcome?.kind !== 'answered') return;
		if (outcome.answer.kind === 'limits') this.#take({ machine, report: outcome.answer.limits });
		this.#askQuiet(machine);
	}

	/**
	 * Asks the Codex that is open on `machine`, once nobody there was told anything for a while, or
	 * else looks again when that may be so. Of several accounts it is the one told last.
	 */
	#askQuiet(machine: WorkbenchPlacement): void {
		const still = this.#codex.get(machine);
		const last = lastCodexAccount(this.#limitsOf(machine));
		if (still === undefined || last === null || !this.#inSight) return;
		const key = accountKey(machine, last.account);
		const now = Date.now();
		const due = Math.max(
			still + QUIET_FOR,
			last.at + QUIET_FOR,
			this.#awake + SETTLES_FOR,
			this.#left.get(key) ?? 0,
		);
		if (due > now) {
			this.#plan(due - now);
			return;
		}
		void this.#run(key, machine, last.account).then((refused) => {
			if (refused === null) this.#say(key, null);
			this.#askQuiet(machine);
		});
	}

	/** Has the Agent's own command run, or waits for the run there is; null once it said something. */
	#run(
		key: string,
		machine: WorkbenchPlacement,
		account: LimitsAccount,
	): Promise<LimitsRefusal | null> {
		const running = this.#runs.get(key);
		if (running !== undefined) return running;
		const run = this.#askAgent(machine, account).then((refused) => {
			this.#runs.delete(key);
			const soon = refused?.reason === 'too-soon' ? refused.until : undefined;
			this.#left.set(key, soon ?? Date.now() + (refused === null ? QUIET_FOR : LEFT_FOR));
			return refused;
		});
		this.#runs.set(key, run);
		return run;
	}

	async #askAgent(
		machine: WorkbenchPlacement,
		account: LimitsAccount,
	): Promise<LimitsRefusal | null> {
		const { agent, id, name } = account;
		const outcome = await this.#usage
			.ask(
				machine,
				{ account: name, agent, kind: 'ask', ...(id !== undefined && { id }) },
				this.#signal,
			)
			.catch(() => null);
		const answer = outcome?.kind === 'answered' ? outcome.answer : null;
		if (answer?.kind === 'asked') {
			this.#take({ machine, report: answer.limits });
			return null;
		}
		const refused = answer?.kind === 'refused' ? answer : null;
		return {
			at: Date.now(),
			kind: 'refused',
			reason: refused?.reason ?? 'failed',
			until: refused?.until,
		};
	}

	#limitsOf(machine: WorkbenchPlacement): MachineLimits | undefined {
		return this.#snapshot.machines.find((limits) => limits.machine === machine);
	}

	/** Takes what a machine says; one that is away keeps what it said last. */
	#take(limits: MachineLimits): void {
		const { machines } = this.#snapshot;
		const others = machines.filter(({ machine }) => machine !== limits.machine);
		const place = machines.findIndex(({ machine }) => machine === limits.machine);
		if (limits.machine === HERE) others.unshift(limits);
		else if (place < 0) others.push(limits);
		else others.splice(place, 0, limits);
		this.#show({ ...this.#snapshot, machines: others });
	}

	#say(key: string, asking: LimitsAsking | null): void {
		if (asking === null && !this.#snapshot.asked.has(key)) return;
		const asked = new Map(this.#snapshot.asked);
		if (asking === null) asked.delete(key);
		else asked.set(key, asking);
		this.#show({ ...this.#snapshot, asked });
	}

	#show(snapshot: WorkbenchLimitsSnapshot): void {
		this.#snapshot = snapshot;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * The account of Codex on a machine that was told its limits last, with that time, where its Codex
 * can be asked. The records do not say which one an open Codex uses.
 */
function lastCodexAccount(
	limits: MachineLimits | undefined,
): { readonly account: LimitsAccount; readonly at: number } | null {
	if (limits?.report.asks.includes(CODEX) !== true) return null;
	const { accounts, limits: told } = limits.report;
	const own = accounts.flatMap((account, place) => {
		const times = told.filter((each) => each.account === place).map(({ at }) => at);
		return account.agent === CODEX ? [{ account, at: Math.max(0, ...times) }] : [];
	});
	return own.sort((one, other) => other.at - one.at)[0] ?? null;
}
