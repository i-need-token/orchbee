import type { UsageOutcome, WorkbenchPlacement } from '../../../types/workbench-usage';
import type { UsagePageSource } from '../../../types/workbench-usage-page';
import { clockOffsets } from './usage-clock';
import type { UsageReport } from './usage-table';

type UsageFailure = Extract<UsageOutcome, { readonly kind: 'failed' }>['reason'];

/** What the page knows of one machine. */
export interface MachineReading {
	readonly machine: WorkbenchPlacement;
	/** Its last report, which stays while it does not answer. */
	readonly report: UsageReport | null;
	/** Why its last answer brought none. */
	readonly failure: UsageFailure | null;
}

/** The computer the Session runs on, which every answer's list of machines begins with. */
const HERE = 'local';
/** Until a machine that reads its records for the first time has a first number to show. */
const LOOKING_MILLISECONDS = 200;
/** While it reads the rest of them, its sums still grow. */
const GROWING_MILLISECONDS = 1_000;
/** A machine that was read looks through its folders for each question, so it is asked seldom. */
const SETTLED_MILLISECONDS = 20_000;

/**
 * The reports of all machines. Each is asked on its own, so a slow one holds up no other, and only
 * while the person can see the page.
 */
export class UsageReports {
	readonly #source: UsagePageSource;
	readonly #listeners = new Set<() => void>();
	readonly #loops = new Map<WorkbenchPlacement, AbortController>();
	#readings: readonly MachineReading[] = [];
	#inSight = false;

	constructor(source: UsagePageSource) {
		this.#source = source;
	}

	readonly getSnapshot = (): readonly MachineReading[] => this.#readings;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Asks while the page is `inSight`, at once when it comes there. */
	show(inSight: boolean): void {
		if (this.#inSight === inSight) return;
		this.#inSight = inSight;
		if (!inSight) {
			for (const loop of this.#loops.values()) loop.abort();
			this.#loops.clear();
			return;
		}
		this.#follow(HERE);
		for (const { machine } of this.#readings) this.#follow(machine);
	}

	/** Asks `machine` again and again until the page is out of sight or the machine is gone. */
	#follow(machine: WorkbenchPlacement): void {
		if (this.#loops.has(machine)) return;
		const loop = new AbortController();
		this.#loops.set(machine, loop);
		void this.#run(machine, loop.signal);
	}

	async #run(machine: WorkbenchPlacement, signal: AbortSignal): Promise<void> {
		while (!signal.aborted) {
			const known = this.#reading(machine)?.report?.version;
			const outcome = await this.#source
				.ask(
					machine,
					{ kind: 'report', offsets: clockOffsets(new Date()), ...(known && { known }) },
					signal,
				)
				.catch(() => ({ kind: 'failed', machines: [], reason: 'unavailable' }) as const);
			if (signal.aborted) return;
			this.#take(machine, outcome);
			const report = this.#reading(machine)?.report ?? null;
			// The first report is what the machine knew already, and the next one brings what is new.
			await pause(known === undefined && report !== null ? 0 : untilNext(report), signal);
		}
	}

	#take(machine: WorkbenchPlacement, outcome: UsageOutcome): void {
		const reading = this.#reading(machine);
		const failure = outcome.kind === 'failed' ? outcome.reason : null;
		const answer = outcome.kind === 'answered' ? outcome.answer : null;
		const report = answer?.kind === 'report' ? answer.report : (reading?.report ?? null);
		const known = outcome.machines.length > 0 ? outcome.machines : null;
		const machines = known ?? (reading === undefined ? [machine] : null);
		if (
			reading !== undefined &&
			reading.report === report &&
			reading.failure === failure &&
			(machines === null || sameMachines(machines, this.#readings))
		) {
			return;
		}
		const next = { failure, machine, report };
		const others = new Map(this.#readings.map((other) => [other.machine, other]));
		others.set(machine, next);
		this.#readings = (machines ?? [...others.keys()]).map(
			(each) => others.get(each) ?? { failure: null, machine: each, report: null },
		);
		for (const each of this.#readings) this.#follow(each.machine);
		for (const [each, loop] of this.#loops) {
			if (this.#reading(each) !== undefined) continue;
			loop.abort();
			this.#loops.delete(each);
		}
		for (const listener of this.#listeners) listener();
	}

	#reading(machine: WorkbenchPlacement): MachineReading | undefined {
		return this.#readings.find((reading) => reading.machine === machine);
	}
}

/** How long a machine whose last answer was `report` is left alone. */
function untilNext(report: UsageReport | null): number {
	if (report?.progress === undefined) return SETTLED_MILLISECONDS;
	return report.rows.minute.length === 0 ? LOOKING_MILLISECONDS : GROWING_MILLISECONDS;
}

function sameMachines(
	machines: readonly WorkbenchPlacement[],
	readings: readonly MachineReading[],
): boolean {
	return (
		machines.length === readings.length &&
		machines.every((machine, index) => readings[index]?.machine === machine)
	);
}

/** Resolves after `milliseconds`, or as soon as `signal` is aborted. */
function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const done = (): void => {
			clearTimeout(timer);
			signal.removeEventListener('abort', done);
			resolve();
		};
		const timer = setTimeout(done, milliseconds);
		signal.addEventListener('abort', done);
	});
}
