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
import type { UsageQuestion, WorkbenchPlacement, WorkbenchUsage } from '../types/workbench-usage';
import { workbenchAgentLabel } from '../utils/workbench-agent-names';

/** The computer the Session runs on, whose answers name every machine that can be asked. */
const HERE = 'local';
/** How far apart two looks are at least, in milliseconds. */
const LOOKS_APART = 15_000;
/** How long an Agent takes to write down what its last answer told it, in milliseconds. */
const WRITES_FOR = 1_500;
/** How far apart the looks are during a long turn, whose Agent says nothing else, in milliseconds. */
const WORKS_FOR = 60_000;
/** How old the numbers of an open Agent's account become before it is asked, in milliseconds. */
const FRESH_FOR = 5 * 60_000;
/** How far apart two questions about one account are at least, in milliseconds. */
const QUESTIONS_APART = 60_000;
/**
 * How long an account is left alone at most after its Agent could not say, in milliseconds: after the
 * first time for the shortest time between two questions, and twice as long after each further one.
 */
const RETRIES_WITHIN = 15 * 60_000;
/** How far apart the beats are that tell whether the computer slept, in milliseconds. */
const BEATS_APART = 30_000;
/** The gap between two beats that only a sleep leaves, in milliseconds. */
const SLEEPS_FOR = 2 * 60_000;
/**
 * How long an Agent is open, or the computer awake again, before its account is asked, in
 * milliseconds. The Agent may renew its sign-in then, and two that do so at once can lose it.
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
	/** When it is asked unless it has news before, in Unix milliseconds. */
	readonly due: number;
	readonly key: string;
}

/** What is known of the windows of an account that are for the same models. */
interface Allowance {
	/** When its Agent was last told how much of them is used, in Unix milliseconds. */
	readonly told: number;
	/** When the first of them starts again; its machine leaves it out from then on. */
	readonly restarts: number;
	/** When their models were last used, where only the answer to a question says how much. */
	readonly moved: number;
}

/** How the questions about an account went. */
interface Questions {
	/** When the last one ended, in Unix milliseconds. */
	readonly at: number;
	/** When one was last answered. */
	readonly answered: number;
	/** How many failed in a row since. */
	readonly failed: number;
	/** Before when none is put without a press; without an end where that takes news. */
	readonly rests: number;
	/** When the Agent had last been told how much is used as the last one ended. */
	readonly told: number;
}

/** Who has an account asked: the person by a press, or the clock of the window. */
type Asker = Extract<UsageQuestion, { readonly kind: 'ask' }>['by'];

const UNTOLD: Allowance = { moved: 0, restarts: Infinity, told: 0 };
const UNASKED: Questions = { answered: 0, at: 0, failed: 0, rests: 0, told: 0 };

/**
 * Follows what the machines know of the accounts' limits while the window is in sight. A machine
 * answers from what its Agents wrote down, so that asks no company and starts no Agent.
 *
 * What was written down says nothing of an account that is in use on another device, of a window that
 * started again, or of an allowance that only the answer to a question names. So the account of an
 * Agent that is open here is asked by the Agent's own command, as a press of the person's does it,
 * once its numbers are not fresh any more. While none of its Agents is open, no account is.
 */
export class WorkbenchLimitsWatch implements WorkbenchLimits {
	readonly #usage: Pick<WorkbenchUsage, 'ask'>;
	readonly #listeners = new Set<() => void>();
	/**
	 * The keys of the accounts that are asked for a press alone, since a question starts programs that
	 * the person set up for the Agent.
	 */
	readonly #personOnly = new Set<string>();
	/** The allowances of each account by its key, each by the models it is for: '' for all. */
	readonly #allowances = new Map<string, Map<string, Allowance>>();
	/** The machines whose answer is under way. */
	readonly #asked = new Set<WorkbenchPlacement>();
	/** The machines on which an account is being asked without a press. */
	readonly #askedAlone = new Set<WorkbenchPlacement>();
	/** The questions that were put, by the keys of the accounts. */
	readonly #questions = new Map<string, Questions>();
	/** The Agents' own commands that run, by the keys of the accounts. */
	readonly #runs = new Map<string, Promise<LimitsRefusal | null>>();
	/** A question goes on until its answer, whether the window is in sight or not. */
	readonly #signal = new AbortController().signal;
	/** When the computer was last found awake after a sleep. */
	#awake = 0;
	#beatAt = 0;
	#beats: ReturnType<typeof setInterval> | null = null;
	#due = 0;
	/** The keys of the accounts that the person hid. */
	#hidden: readonly string[] = [];
	#inSight = false;
	#lookedAt = 0;
	/** The open Agents of each machine, by their labels. */
	#open: ReadonlyMap<string, ReadonlyMap<string, OpenAgents>> = new Map();
	/** Whether the next look may come too early for what an Agent only asks for after its turn. */
	#settling = false;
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
		if (this.#beats === null) {
			this.#beatAt = Date.now();
			// Out of sight too: a sleep is told by the gap it leaves.
			this.#beats = setInterval(this.#beat, BEATS_APART);
		}
		if (this.#inSight === inSight) return;
		this.#inSight = inSight;
		if (inSight) this.#plan(0);
		else this.#rest();
	};

	/** Stops with the window it is for, until that is shown again. */
	readonly close = (): void => {
		this.#inSight = false;
		this.#rest();
		if (this.#beats !== null) clearInterval(this.#beats);
		this.#beats = null;
	};

	/**
	 * An Agent began or ended something, or the window is used again. No account whose key is `hidden`
	 * is asked without a press.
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
		this.#settling = true;
		this.#plan(WRITES_FOR);
	};

	readonly look = (): void => this.#plan(0);

	readonly ask = async (machine: WorkbenchPlacement, account: LimitsAccount): Promise<boolean> => {
		const key = accountKey(machine, account);
		if (this.#snapshot.asked.get(key)?.kind === 'asking') return false;
		this.#say(key, { kind: 'asking' });
		const refused = await this.#run(key, machine, account, 'person');
		this.#say(key, refused);
		this.#askNext(machine);
		return refused === null;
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

	readonly #beat = (): void => {
		const now = Date.now();
		if (now - this.#beatAt > SLEEPS_FOR) this.#awake = now;
		this.#beatAt = now;
	};

	readonly #readAll = (): void => {
		this.#timer = null;
		this.#lookedAt = Date.now();
		void this.#read(HERE);
		if (this.#working) this.#plan(WORKS_FOR);
		else if (this.#settling) this.#plan(LOOKS_APART);
		this.#settling = false;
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
		if (outcome?.kind === 'answered') {
			if (outcome.answer.kind === 'limits') this.#take({ machine, report: outcome.answer.limits });
			this.#askNext(machine);
		} else if (this.#open.has(machine)) {
			// Nothing else may bring the look before the next question.
			this.#plan(WORKS_FOR);
		}
	}

	/**
	 * Asks the account on `machine` whose turn is next, if that has come, or else looks again when it
	 * has. One after the other, so that the computer does not start several Agents at once.
	 */
	#askNext(machine: WorkbenchPlacement): void {
		// The computer may have slept since the look before this.
		this.#beat();
		if (!this.#inSight || this.#askedAlone.has(machine)) return;
		const [next] = this.#openAccounts(machine).sort((one, other) => one.due - other.due);
		if (next === undefined || next.due === Infinity) return;
		const delay = next.due - Date.now();
		if (delay > 0) {
			this.#plan(delay);
			return;
		}
		this.#askedAlone.add(machine);
		void this.#run(next.key, machine, next.account, 'clock').then((refused) => {
			this.#askedAlone.delete(machine);
			if (refused === null) this.#say(next.key, null);
			// Someone else asked just now, so what that told is there.
			else if (refused.reason === 'too-soon') this.#plan(0);
			this.#askNext(machine);
		});
	}

	/**
	 * The accounts that the open Agents of `machine` use, without those the person hid and those that
	 * are asked for a press alone. Nothing says which those are where an Agent has several there: it is those that had news since without being
	 * asked, and until one had, the one that had news last.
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
				return account.agent === agent ? { account, key, told: this.#toldAt(key) } : [];
			});
			for (const { key, told } of own) {
				const asked = this.#questions.get(key) ?? UNASKED;
				if (told > Math.max(open.since, asked.told)) open.used.add(key);
			}
			const used = own.filter(({ key }) => open.used.has(key));
			const last = [...own].sort((one, other) => other.told - one.told).slice(0, 1);
			return (used.length > 0 ? used : last)
				.filter(({ key }) => !this.#hidden.includes(key) && !this.#personOnly.has(key))
				.map(({ account, key }) => ({ account, due: this.#dueAt(key, open.since), key }));
		});
	}

	/** When the account `key` is asked, whose Agent is open since `since`, in Unix milliseconds. */
	#dueAt(key: string, since: number): number {
		const allowances = [...(this.#allowances.get(key)?.values() ?? [])];
		const asked = this.#questions.get(key) ?? UNASKED;
		const told = this.#toldAt(key);
		const stale = Math.min(
			Math.max(told, asked.answered, since) + FRESH_FOR,
			...allowances.map(({ restarts }) => restarts),
			...allowances.flatMap((own) => (own.moved > own.told ? own.told + FRESH_FOR : [])),
		);
		const rests = asked.rests === Infinity && told > asked.told ? 0 : asked.rests;
		const settled = Math.max(this.#awake, since) + SETTLES_FOR;
		return Math.max(stale, asked.at + QUESTIONS_APART, rests, settled);
	}

	/** When any machine last had news of how much the account `key` used, in Unix milliseconds. */
	#toldAt(key: string): number {
		const allowances = [...(this.#allowances.get(key)?.values() ?? [])];
		return Math.max(0, ...allowances.map(({ told }) => told));
	}

	/** Has the Agent's own command run, or waits for the run there is; null once it said something. */
	#run(
		key: string,
		machine: WorkbenchPlacement,
		account: LimitsAccount,
		by: Asker,
	): Promise<LimitsRefusal | null> {
		const running = this.#runs.get(key);
		if (running !== undefined) {
			return running.then((refused) =>
				by === 'person' && refused?.reason === 'person-only'
					? this.#run(key, machine, account, by)
					: refused,
			);
		}
		const run = this.#askAgent(key, machine, account, by).then((refused) => {
			this.#runs.delete(key);
			if (refused?.reason === 'person-only') this.#personOnly.add(key);
			const before = this.#questions.get(key) ?? UNASKED;
			this.#questions.set(key, afterQuestion(before, refused, this.#toldAt(key)));
			return refused;
		});
		this.#runs.set(key, run);
		return run;
	}

	async #askAgent(
		key: string,
		machine: WorkbenchPlacement,
		account: LimitsAccount,
		by: Asker,
	): Promise<LimitsRefusal | null> {
		const { agent, id, name } = account;
		const outcome = await this.#usage
			.ask(
				machine,
				{ account: name, agent, by, kind: 'ask', ...(id !== undefined && { id }) },
				this.#signal,
			)
			.catch(() => null);
		const answer = outcome?.kind === 'answered' ? outcome.answer : null;
		if (answer?.kind === 'asked') {
			// The answer names all there is, so a window it leaves out is not waited for.
			this.#allowances.delete(key);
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
		this.#learn(limits);
		const { machines } = this.#snapshot;
		const others = machines.filter(({ machine }) => machine !== limits.machine);
		const place = machines.findIndex(({ machine }) => machine === limits.machine);
		if (limits.machine === HERE) others.unshift(limits);
		else if (place < 0) others.push(limits);
		else others.splice(place, 0, limits);
		this.#show({ ...this.#snapshot, machines: others });
	}

	/** Keeps the newest word of all machines about each allowance that `report` names. */
	#learn({ machine, report }: MachineLimits): void {
		const now = Date.now();
		for (const { account, at, windows } of report.limits) {
			const known = report.accounts[account];
			if (known === undefined) continue;
			const key = accountKey(machine, known);
			const allowances = this.#allowances.get(key) ?? new Map<string, Allowance>();
			this.#allowances.set(key, allowances);
			for (const { models = '', resetsAt = 0, used } of windows) {
				const before = allowances.get(models) ?? UNTOLD;
				const restarts = resetsAt > now ? resetsAt : Infinity;
				if (used === undefined) {
					if (models !== '') {
						allowances.set(models, { ...before, moved: Math.max(before.moved, at) });
					}
				} else if (at > before.told) {
					allowances.set(models, { ...before, restarts, told: at });
				} else if (at === before.told) {
					allowances.set(models, { ...before, restarts: Math.min(before.restarts, restarts) });
				}
			}
		}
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
 * How the questions about an account went after one more, answered or `refused` now, as its Agent had
 * been told `told` how much is used.
 */
function afterQuestion(before: Questions, refused: LimitsRefusal | null, told: number): Questions {
	const now = Date.now();
	if (refused === null) return { answered: now, at: now, failed: 0, rests: 0, told };
	const { reason, until = 0 } = refused;
	if (reason === 'too-soon') {
		return { ...before, rests: Math.max(now + LOOKS_APART, until), told };
	}
	if (reason !== 'failed') return { ...before, at: now, rests: Infinity, told };
	const retry = Math.min(QUESTIONS_APART * 2 ** before.failed, RETRIES_WITHIN);
	return {
		...before,
		at: now,
		failed: before.failed + 1,
		rests: Math.max(now + retry, until),
		told,
	};
}
