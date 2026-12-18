/** How many commands the "/" menu lists as used lately. */
const MOST_RECENT = 5;

const NONE: readonly string[] = [];

/**
 * The commands the person ran from one view's input box, the latest first, which its "/" menu lists
 * first while nothing follows the `/`. They last while the view shows; nothing stores them.
 */
export class RecentCommands {
	readonly #listeners = new Set<() => void>();
	#names: readonly string[] = NONE;

	/** The commands' names, the latest first, the same list until one more is used. */
	readonly names = (): readonly string[] => this.#names;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Puts the command first. */
	used(name: string): void {
		if (this.#names[0] === name) return;
		this.#names = [name, ...this.#names.filter((one) => one !== name)].slice(0, MOST_RECENT);
		for (const listener of this.#listeners) listener();
	}
}
