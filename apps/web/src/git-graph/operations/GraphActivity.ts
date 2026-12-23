import { gitGraphOperationsMessages, type IntlShape } from '@orchbee/i18n';

/** What Git is busy with for the graph. */
export type GraphActivityKind =
	| 'delete'
	| 'fetch'
	| 'merge'
	| 'other'
	| 'pick'
	| 'pull'
	| 'push'
	| 'rebase'
	| 'revert'
	| 'rewrite'
	| 'stash'
	| 'switch';

/** What the graph's commands have Git do now, in words for the view to show. */
export class GraphActivity {
	readonly #intl: () => IntlShape;
	readonly #listeners = new Set<() => void>();
	#running: readonly GraphActivityKind[] = [];

	public constructor(intl: () => IntlShape) {
		this.#intl = intl;
	}

	/** What runs, the latest begun; null while nothing does. */
	public readonly state = (): string | null => {
		const act = this.#running.at(-1);
		return act === undefined
			? null
			: this.#intl().formatMessage(gitGraphOperationsMessages.activity, { act });
	};

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	public async during<Result>(act: GraphActivityKind, run: () => Promise<Result>): Promise<Result> {
		this.#set([...this.#running, act]);
		try {
			return await run();
		} finally {
			const ended = this.#running.lastIndexOf(act);
			this.#set(this.#running.filter((_running, place) => place !== ended));
		}
	}

	#set(running: readonly GraphActivityKind[]): void {
		this.#running = running;
		for (const listener of this.#listeners) listener();
	}
}
