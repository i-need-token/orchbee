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
import { workbenchAgentLabel } from '../utils/workbench-agent-names';

/** The computer the Session runs on, whose answers name every machine that can be asked. */
const HERE = 'local';
/** How far apart two looks are at least, in milliseconds. */
const LOOKS_APART = 15_000;
/** How long an Agent takes to write down what its last answer told it, in milliseconds. */
const WRITES_FOR = 1_500;
/** How far apart the looks are during a long turn, whose Agent says nothing else, in milliseconds. */
const WORKS_FOR = 60_000;
/** How long the account of an open Agent is without news before it is asked by itself, in milliseconds. */
const QUIET_FOR = 5 * 60_000;
/** How long an account is left alone after its Agent could not say, in milliseconds. */
const LEFT_FOR = 60 * 60_000;
/**
 * How long the window is back in sight, or the computer awake, before an account is asked by itself,
 * in milliseconds. An open Agent renews the sign-in that both use within that time, and two that
 * renew it at once can lose it.
 */
const SETTLES_FOR = 2 * 60_000;

/** The Agents of one kind that are open on a machine. */
interface OpenAgents {
	/** A time at which the first of them already was, in Unix milliseconds. */
	readonly since: number;
	/** The keys of the accounts that had news since then without being asked. */
	readonly used: Set<string>;
}

/** An account that is taken for the one an open Agent uses. */
interface OpenAccount {
	readonly account: LimitsAccount;
	/** When it is asked by itself unless it has news before, in Unix milliseconds. */
	readonly due: number;
	readonly key: string;
}

/**
 * Follows what the machines know of the accounts' limits while the window is in sight. A machine
 * answers from what its Agents wrote down, so no company is asked and no Agent is started. That
 * takes a press of the person's, which runs the Agent's own command once.
 *
 * What was written down says nothing of an account that is in use on another device, and some Agents
 * write nothing down. So the account of an Agent that is open here is asked without a press whenever
 * it was without news for a while. While none is open, no account is.
 */
export class WorkbenchLimitsWatch implements WorkbenchLimits {
	readonly #usage: Pick<WorkbenchUsage, 'ask'>;
	readonly #listeners = new Set<() => void>();
	/** The machines whose answer is under way. */
	readonly #asked = new Set<WorkbenchPlacement>();
	/** What the Agents' own commands told last, by the keys of the accounts: the time of it. */
	readonly #answered = new Map<string, number>();
	/** The machines on which an account is being asked by itself. */
	readonly #askedAlone = new Set<WorkbenchPlacement>();
	/** The keys of the accounts that the person hid. */
	#hidden: readonly string[] = [];
	/** The open Agents of each machine, by their labels. */
	#open: ReadonlyMap<string, ReadonlyMap<string, OpenAgents>> = new Map();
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
	/** When the window went out of sight. */
	#wentAt = 0;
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
		const now = Date.now();
		if (inSight) {
			// The computer may have slept meanwhile.
			if (now - this.#wentAt > QUIET_FOR) this.#awake = now;
			this.#plan(0);
		} else {
			this.#wentAt = now;
			this.#rest();
		}
	};

	/**
	 * An Agent began or ended something, or the window is used again. The accounts whose keys are
	 * `hidden` are not asked without a press.
	 */
	readonly hear = ({ open, working }: LimitsAgents, hidden: readonly string[] = []): void => {
		const now = Date.now();
		const before = this.#open;
		this.#open = new Map(
			[...open].map(([machine, agents]) => {
				const known = before.get(machine);
				const still = [...agents].map(([agent, since]): [string, OpenAgents] => [
					agent,
					known?.get(agent) ?? { since: since ?? now, used: new Set() },
				]);
				return [machine, new Map(still)];
			}),
		);
		this.#hidden = hidden;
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
	 * Asks the account on `machine` whose turn is next, if that has come, or else looks again when it
	 * has. One after the other, so that the computer does not start several Agents at once.
	 */
	#askQuiet(machine: WorkbenchPlacement): void {
		if (!this.#inSight || this.#askedAlone.has(machine)) return;
		const [next] = this.#openAccounts(machine).sort((one, other) => one.due - other.due);
		if (next === undefined) return;
		const now = Date.now();
		if (next.due > now) {
			this.#plan(next.due - now);
			return;
		}
		this.#askedAlone.add(machine);
		void this.#run(next.key, machine, next.account).then((refused) => {
			this.#askedAlone.delete(machine);
			if (refused === null) this.#say(next.key, null);
			this.#askQuiet(machine);
		});
	}

	/**
	 * The accounts that the open Agents of `machine` use. Nothing says which those are where an Agent
	 * has several there: it is those that had news since without being asked, and until one had, the
	 * one that had news last.
	 */
	#openAccounts(machine: WorkbenchPlacement): OpenAccount[] {
		const report = this.#limitsOf(machine)?.report;
		const agents = this.#open.get(machine);
		if (report === undefined || agents === undefined) return [];
		return report.asks.flatMap((agent) => {
			const open = agents.get(workbenchAgentLabel(agent));
			if (open === undefined) return [];
			const own = report.accounts.flatMap((account) => {
				const key = accountKey(machine, account);
				if (account.agent !== agent || this.#hidden.includes(key)) return [];
				return { account, key, told: this.#toldAt(key) };
			});
			for (const { key, told } of own) {
				if (told > Math.max(open.since, this.#answered.get(key) ?? 0)) open.used.add(key);
			}
			const used = own.filter(({ key }) => open.used.has(key));
			const last = [...own].sort((one, other) => other.told - one.told).slice(0, 1);
			return (used.length > 0 ? used : last).map(({ account, key, told }) => ({
				account,
				due: Math.max(
					open.since + QUIET_FOR,
					told + QUIET_FOR,
					this.#awake + SETTLES_FOR,
					this.#left.get(key) ?? 0,
				),
				key,
			}));
		});
	}

	/** When any machine last had news of the account `key`, in Unix milliseconds. */
	#toldAt(key: string): number {
		const times = this.#snapshot.machines.flatMap(({ machine, report }) =>
			report.limits.flatMap(({ account, at }) => {
				const known = report.accounts[account];
				return known !== undefined && accountKey(machine, known) === key ? at : [];
			}),
		);
		return Math.max(0, ...times);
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
			if (refused === null) this.#answered.set(key, this.#toldAt(key));
			this.#left.set(key, restsUntil(refused, Date.now()));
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

/** Until when an account is not asked by itself, after its Agent was asked at `now`. */
function restsUntil(refused: LimitsRefusal | null, now: number): number {
	if (refused === null) return now + QUIET_FOR;
	if (refused.reason !== 'too-soon') return now + LEFT_FOR;
	return Math.max(now + LOOKS_APART, refused.until ?? 0);
}
