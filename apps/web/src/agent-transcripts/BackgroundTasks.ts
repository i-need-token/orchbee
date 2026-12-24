import type { BackgroundTask } from '../agent-conversation-model';

/** A task as the record that starts it says; what it leaves out there is none of, or is not known. */
type StartedTask = Pick<BackgroundTask, 'kind' | 'startedAt' | 'stepId' | 'title'> &
	Partial<Pick<BackgroundTask, 'conversation' | 'description' | 'endsAt' | 'nextFireAt'>>;

/**
 * What an Agent started and went on without waiting for, by the id the Agent's reports name each by,
 * from the record that says it started until one that says it ended. Every report that it ended takes
 * it out, so what is left is what the Agent last said goes on.
 */
export class BackgroundTasks {
	readonly #tasks = new Map<string, BackgroundTask>();

	get(id: string): BackgroundTask | undefined {
		return this.#tasks.get(id);
	}

	/** Starts a task, or says anew how one that goes on stands. */
	start(id: string, task: StartedTask): void {
		this.#tasks.set(id, {
			canStop: false,
			conversation: null,
			description: null,
			endsAt: null,
			id,
			nextFireAt: null,
			state: task.kind === 'schedule' ? 'waiting' : 'running',
			...task,
		});
	}

	end(id: string): void {
		this.#tasks.delete(id);
	}

	endWhere(ended: (task: BackgroundTask) => boolean): void {
		// A map lets the entry it is at go while it iterates.
		for (const [id, task] of this.#tasks) if (ended(task)) this.#tasks.delete(id);
	}

	/** The tasks that go on, in the order they started. */
	list(): readonly BackgroundTask[] {
		return [...this.#tasks.values()];
	}
}
