import { accountKey } from '../components/workbench-usage-page/model/usage-table';
import type {
	LimitsAccount,
	LimitsAsking,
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

/**
 * Follows what the machines know of the accounts' limits while the window is in sight. A machine
 * answers from what its Agents wrote down, so no company is asked and no Agent is started; that
 * takes a press of the person's, which runs the Agent's own command once.
 */
export class WorkbenchLimitsWatch implements WorkbenchLimits {
	readonly #usage: Pick<WorkbenchUsage, 'ask'>;
	readonly #listeners = new Set<() => void>();
	/** The machines whose answer is under way. */
	readonly #asked = new Set<WorkbenchPlacement>();
	/** A question goes on until its answer, whether the window is in sight or not. */
	readonly #signal = new AbortController().signal;
	#due = 0;
	#inSight = false;
	#lookedAt = 0;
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
		if (this.#inSight === inSight) return;
		this.#inSight = inSight;
		if (inSight) this.#plan(0);
		else this.#rest();
	};

	/** An Agent began or ended something, and one of them is at `working` now or none is. */
	readonly hear = (working: boolean): void => {
		this.#working = working;
		this.#settling = true;
		this.#plan(WRITES_FOR);
	};

	readonly look = (): void => this.#plan(0);

	readonly ask = (machine: WorkbenchPlacement, account: LimitsAccount): void => {
		const key = accountKey(machine, account);
		if (this.#snapshot.asked.get(key)?.kind !== 'asking')
			void this.#askAgent(key, machine, account);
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
		if (outcome?.kind === 'answered' && outcome.answer.kind === 'limits') {
			this.#take({ machine, report: outcome.answer.limits });
		}
	}

	async #askAgent(key: string, machine: WorkbenchPlacement, account: LimitsAccount): Promise<void> {
		this.#say(key, { kind: 'asking' });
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
			this.#say(key, null);
			return;
		}
		const refused = answer?.kind === 'refused' ? answer : null;
		this.#say(key, {
			at: Date.now(),
			kind: 'refused',
			reason: refused?.reason ?? 'failed',
			until: refused?.until,
		});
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
