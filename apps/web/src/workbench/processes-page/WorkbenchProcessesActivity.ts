import type { WorkbenchProcessInput } from '../actions/workbench-action-ids';
import type { WorkbenchProcessesFailure } from '../types/workbench-processes';
import { processActivityKey } from './activity-keys';

/** What a person asked of a process or a port in this window. */
export type WorkbenchProcessesRequest = 'end' | 'forward' | 'stop' | 'stop-forwarding';

/** How a request stands: under way, or why it came to nothing, until the next one. */
export type WorkbenchProcessesActivityState =
	| { readonly kind: 'pending'; readonly request: WorkbenchProcessesRequest }
	| {
			readonly kind: 'failed';
			readonly reason: WorkbenchProcessesFailure | 'still-running';
			readonly request: WorkbenchProcessesRequest;
	  };

type Activities = ReadonlyMap<string, WorkbenchProcessesActivityState>;

/**
 * How long something told to end has to leave the list before its row says it still runs: the five
 * seconds a program may take to end by itself, and the reading after it was made to.
 */
const LEAVING_MILLISECONDS = 9_000;

/**
 * What this window asked of services, processes and ports, which their rows show in place, in every
 * page of the window: under way until what was told to end left the list, or why it did not happen.
 */
export class WorkbenchProcessesActivity {
	#activities: Activities = new Map();
	readonly #leaving = new Map<string, ReturnType<typeof setTimeout>>();
	readonly #listeners = new Set<() => void>();

	readonly getSnapshot = (): Activities => this.#activities;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	begin(key: string, request: WorkbenchProcessesRequest): void {
		this.#forget(key);
		this.#put(key, { kind: 'pending', request });
	}

	/** The request was carried out, or what it was about is gone. */
	settle(key: string): void {
		this.#forget(key);
		if (!this.#activities.has(key)) return;
		const next = new Map(this.#activities);
		next.delete(key);
		this.#publish(next);
	}

	fail(key: string, request: WorkbenchProcessesRequest, reason: WorkbenchProcessesFailure): void {
		this.#forget(key);
		this.#put(key, { kind: 'failed', reason, request });
	}

	/** A process was told to end, which its row says until it left the list or its time is up. */
	awaitLeaving(key: string, request: 'end' | 'stop'): void {
		this.#forget(key);
		this.#leaving.set(
			key,
			setTimeout(() => {
				this.#leaving.delete(key);
				this.#put(key, { kind: 'failed', reason: 'still-running', request });
			}, LEAVING_MILLISECONDS),
		);
	}

	/** Forgets the stops, or the ends, of what a report no longer lists. */
	follow(request: 'end' | 'stop', listed: Iterable<WorkbenchProcessInput>): void {
		const asked = [...this.#activities].filter(([, activity]) => activity.request === request);
		if (asked.length === 0) return;
		const present = new Set<string>();
		for (const process of listed) present.add(processActivityKey(process));
		for (const [key] of asked) if (!present.has(key)) this.settle(key);
	}

	dispose(): void {
		for (const timer of this.#leaving.values()) clearTimeout(timer);
		this.#leaving.clear();
		this.#listeners.clear();
	}

	#forget(key: string): void {
		const timer = this.#leaving.get(key);
		if (timer === undefined) return;
		clearTimeout(timer);
		this.#leaving.delete(key);
	}

	#put(key: string, state: WorkbenchProcessesActivityState): void {
		this.#publish(new Map(this.#activities).set(key, state));
	}

	#publish(activities: Activities): void {
		this.#activities = activities;
		for (const listener of this.#listeners) listener();
	}
}
